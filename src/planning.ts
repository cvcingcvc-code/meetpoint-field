import type { Place, Visit } from './types'

export type DailyGoal = { target: number; question: string }
export type PlanStop = Pick<Place, 'city' | 'source' | 'lng' | 'lat'> & {
  placeId: string
  areaName: string
  spotName: string
  peak: string
}
export type DailyPlan = { goal?: DailyGoal; stops: PlanStop[] }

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
  const { goal, stops } = value as Partial<DailyPlan>
  const plan: DailyPlan = { stops: [] }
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
      const key = stopKey(stop)
      if (seen.has(key)) continue
      seen.add(key)
      plan.stops.push(stop)
    }
  }
  return plan
}

// 回到高德选点要用原查询中心，微点坐标会产生另一个 placeId。
export function makeStop(place: Place, spotName: string, peak: string): PlanStop {
  const { id, name, city, source, lng, lat } = place
  return { placeId: id, areaName: name, city, source, lng, lat, spotName, peak }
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
  const visited = new Set(visits.map(stopKey))
  const completed = plan.stops.filter((item) => visited.has(stopKey(item))).length
  return { visited, completed }
}
