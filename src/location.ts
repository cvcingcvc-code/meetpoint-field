import type { MeetingGoal, MeetingGuide, MicroSpot, Place, Point, Strategy, Visit, VisitResult } from './types'
import { sameSpot, type PlanStop } from './planning.ts'
import { readPoint } from './spatial.ts'

// 计划只指定地点。只有回看足迹时，才随成功的定位一起恢复用途。
export type Destination = Pick<PlanStop, 'source' | 'placeId' | 'spotName'> & {
  center: Point | null
  spotPoint?: Point
  spotKind?: Visit['spotKind']
  purpose?: VisitResult['purpose']
  goal?: MeetingGoal
}

export function planDestination(stop: PlanStop): Destination {
  const { source, placeId, spotName, lng, lat } = stop
  return { source, placeId, spotName, center: { lng, lat }, spotPoint: stop.spotPoint }
}

export function visitDestination(visit: Visit, purpose: VisitResult['purpose']): Destination {
  const { source, placeId, spotName } = visit
  // 足迹坐标用于画微点轨迹。高德选点 ID 保存了原查询中心，旧记录也沿用此格式。
  const match = /^amap-(-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)$/.exec(placeId)
  const center = match ? { lng: Number(match[1]), lat: Number(match[2]) } : null
  // 没有类型的旧高德记录仅在原地名和原点坐标都吻合时认作中心。
  const oldCenter = source === 'amap' && center && visit.areaName === spotName &&
    visit.lng === center.lng && visit.lat === center.lat
  const spotKind = visit.spotKind ?? (oldCenter ? 'center' : undefined)
  const goal = visit.purpose === 'conversation' ? visit.goal : undefined
  const spotPoint = source === 'amap' && spotKind !== 'center' ? readPoint(visit) ?? undefined : undefined
  return { source, placeId, spotName, center, purpose, spotKind, goal, spotPoint }
}

// 空字符串沿用默认首项，null 表示明确选中了中心，即使重新查询后出现候选也不代选。
export function candidateIndex(micro: MicroSpot[], name: string | null) {
  if (name === null) return -1
  return name ? micro.findIndex((spot) => spot.name === name) : 0
}

// 提词卡打开后即使候选排序发生变化，打卡仍沿用当时看到的微点、用途与话术。
export function captureRecording(
  place: Place,
  productId: string,
  card: Strategy,
  selectedSpot: string | null,
  purpose: VisitResult['purpose'],
  guide?: MeetingGuide,
  hypothesis?: Visit['hypothesis'],
) {
  if (purpose === 'conversation' && !guide) return
  const point = card.micro[candidateIndex(card.micro, selectedSpot)]
  if (selectedSpot && !point) return
  const spotKind: Visit['spotKind'] = point ? 'candidate' : 'center'
  return { place, productId, card, purpose, point: point ?? place, spotKind, guide, hypothesis }
}

export function restoreSelection(target: Destination, place: Place, micro: MicroSpot[]) {
  if (target.source !== place.source || target.placeId !== place.id || !target.spotName) return null
  if (target.spotKind === 'center') return { place, spotName: null, purpose: target.purpose }
  const match = micro[candidateIndex(micro, target.spotName)]
  if (match && sameSpot(target.spotPoint, match)) {
    return { place, spotName: target.spotName, purpose: target.purpose }
  }
  // 旧演示足迹没有高德中心 ID，保留原先的同名无候选判断。
  if (target.source === 'demo' && target.purpose && !target.spotKind && !micro.length && target.spotName === place.name) {
    return { place, spotName: null, purpose: target.purpose }
  }
  return null
}

// 搜索、地图点击和回定位共用同一请求序列。SDK 即使在取消后返回，也不能覆盖新选择。
export function createPlaceQuery(setBusy: (busy: boolean) => void) {
  type Lookup = (signal: AbortSignal) => Promise<Place | undefined>
  let active: { controller: AbortController; key?: string; result: ReturnType<Lookup> } | undefined
  function cancel() {
    if (!active) return
    active.controller.abort()
    active = undefined
    setBusy(false)
  }
  async function run(
    lookup: Lookup,
    accept: (place: Place) => void,
    fail: (error: unknown) => void,
    key?: string,
  ) {
    // 同一地点的连续定位可以共享查询，但只执行最后一次操作的回调。
    const shared = key && active?.key === key ? active : undefined
    if (!shared) active?.controller.abort()
    const controller = shared?.controller ?? new AbortController()
    const task = { controller, key, result: shared?.result ?? Promise.resolve<Place | undefined>(undefined) }
    active = task
    if (!shared) setBusy(true)
    let place: Place | undefined
    try {
      if (!shared) task.result = lookup(controller.signal)
      place = await task.result
    } catch (error) {
      if (active === task) fail(error)
    }
    if (active !== task) return
    active = undefined
    setBusy(false)
    if (place) accept(place)
  }
  return { run, cancel }
}
