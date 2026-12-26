import { validCheck } from './validation.ts'
import type { NextCheck, Place, Point, Visit } from './types'
import { readPoint } from './spatial.ts'

export type DailyGoal = { target: number; question: string }
export type PlanStop = Pick<Place, 'city' | 'source' | 'lng' | 'lat'> & {
  placeId: string
  areaName: string
  spotName: string
  peak: string
  spotPoint?: Point
}
export type DailyPlan = { goal?: DailyGoal; stops: PlanStop[]; check?: NextCheck }

export function planKey(date: string, productId: string, source: Place['source']) {
  return JSON.stringify([date, productId, source])
}

export function parseGoal(target: string, question: string): DailyGoal | null {
  const count = Number(target)
  if (!Number.isSafeInteger(count) || count < 1) return null
  return { target: count, question: question.trim() }
}

// 本地缓存可能只剩部分字段。跳过损坏的条目，仍可打开地图和其他可用站点。
export function readPlan(value: unknown, source: Place['source']): DailyPlan {
  if (!value || typeof value !== 'object') return { stops: [] }
  const { goal, stops, check } = value as Partial<DailyPlan>
  const plan: DailyPlan = { stops: [] }
  if (validCheck(check)) plan.check = check
  if (goal && Number.isSafeInteger(goal.target) && goal.target > 0 && typeof goal.question === 'string') {
    plan.goal = goal
  }
  if (Array.isArray(stops)) {
    const seen = new Set<string>()
    for (const stop of stops) {
      if (stop?.source !== source) continue
      const labels = [stop.placeId, stop.areaName, stop.spotName, stop.city, stop.peak]
      if (!labels.every((s) => typeof s === 'string') || !stop.placeId.trim() || !stop.spotName.trim()) continue
      if (!Number.isFinite(stop.lng) || !Number.isFinite(stop.lat)) continue
      if (Math.abs(stop.lng) > 180 || Math.abs(stop.lat) > 90) continue
      if (stop.spotPoint !== undefined && !readPoint(stop.spotPoint)) continue
      const key = stopKey(stop)
      if (seen.has(key)) continue
      seen.add(key)
      plan.stops.push(stop)
    }
  }
  return plan
}

// 回到高德选点要用原查询中心，微点坐标会产生另一个 placeId。
export function makeStop(place: Place, spotName: string, peak: string, point?: Partial<Point>): PlanStop {
  const { id, name, city, source, lng, lat } = place
  const spotPoint = source === 'amap' ? readPoint(point) : null
  return { placeId: id, areaName: name, city, source, lng, lat, spotName, peak, ...(spotPoint && { spotPoint }) }
}

// 真实候选点按已记录的位置核对。只容忍坐标小数位精度差异，旧计划仍按原有名称匹配。
export function sameSpot(expected: Point | undefined, actual: Partial<Point>) {
  if (!expected) return true
  const point = readPoint(actual)
  return !!point && Math.abs(expected.lng - point.lng) < 0.00001 && Math.abs(expected.lat - point.lat) < 0.00001
}

export function stopKey({ placeId, spotName }: Pick<Visit, 'placeId' | 'spotName'>) {
  return JSON.stringify([placeId, spotName])
}

export function addStop(plan: DailyPlan, stop: PlanStop): DailyPlan {
  const key = stopKey(stop)
  if (plan.stops.some((item) => stopKey(item) === key)) return plan
  return { ...plan, stops: [...plan.stops, stop] }
}

export function removeStop(plan: DailyPlan, stop: PlanStop): DailyPlan {
  const key = stopKey(stop)
  return { ...plan, stops: plan.stops.filter((item) => stopKey(item) !== key) }
}

// 调用方按当天、产品和来源过滤足迹。临时走访也计入今日目标，只在计划内标记对应站点。
export function planProgress(plan: DailyPlan, visits: Visit[]) {
  const planned = new Map(plan.stops.map((stop) => [stopKey(stop), stop]))
  const visited = new Set(visits.map((visit) => {
    const key = stopKey(visit)
    return sameSpot(planned.get(key)?.spotPoint, visit) ? key : JSON.stringify([key, visit.lng, visit.lat])
  }))
  const completed = plan.stops.filter((item) => visited.has(stopKey(item))).length
  return { visited, completed }
}
