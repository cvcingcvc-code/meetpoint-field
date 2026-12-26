import type { Poi, RawPoi, Point } from './types'

const kinds: [RegExp, string, string][] = [
  [/展览|会展|展会|展厅|展馆/, '会展', '#976a31'],
  [/咖啡|茶饮|奶茶/, '咖啡茶饮', '#ae602c'],
  [/高校|高等院校|大学|学院|研究院|科研|实验室|图书馆|校园/, '高校科研', '#4669a6'],
  [/产业园|科技园|办公|写字楼|商务楼|商务住宅;楼宇|公司企业|孵化|大厦/, '办公园区', '#156554'],
  [/商场|商圈|购物|商业街|百货|商店|零售/, '商场购物', '#985970'],
  [/生活服务|便利店|超市/, '生活服务', '#406978'],
  [/社区|住宅|小区|公寓/, '社区住宅', '#568154'],
  [/餐厅|餐饮|饭店|小吃/, '餐饮', '#bb623c'],
]
// 地图标签、推荐评分和候选点共用一个分类口径。先看返回类型，再用名称补缺。
export function poiCategory(point: RawPoi) {
  return kinds.find(([re]) => re.test(point.type)) ??
    kinds.find(([re]) => re.test(point.name)) ?? [null, '其他', '#73807f'] as const
}

export function classify(points: RawPoi[]): Poi[] {
  const categories = new Map<string, Poi>()
  for (const point of points) {
    const [, label, color] = poiCategory(point)
    const entry = categories.get(label) || { label, count: 0, color }
    entry.count++
    categories.set(label, entry)
  }
  return [...categories.values()].sort((a, b) => b.count - a.count)
}

type SDKPoint = { lng?: number; lat?: number; getLng?: () => number; getLat?: () => number }
export function readPoint(p?: SDKPoint): Point | null {
  try {
    const lng = p?.getLng?.() ?? p?.lng
    const lat = p?.getLat?.() ?? p?.lat
    if (typeof lng !== 'number' || typeof lat !== 'number' || !(Math.abs(lng) <= 180 && Math.abs(lat) <= 90))
      return null
    return { lng, lat }
  } catch {
    return null
  }
}
export type Hit = {
  id?: string
  name?: string
  type?: string
  address?: string
  pname?: string
  province?: string
  cityname?: string
  city?: string
  adname?: string
  district?: string
  distance?: string | number
  location?: SDKPoint
}
export function textOf(input: unknown): string {
  const value = Array.isArray(input) ? input[0] : input
  return typeof value === 'string' ? value.trim() : ''
}

// 同一坐标系下两点的球面距离，只作半径筛选和直线距离估计。
export function distanceMeters(from: Point, to: Point) {
  const r = Math.PI / 180
  const a = Math.sin((from.lat - to.lat) * r / 2) ** 2
    + Math.cos(from.lat * r) * Math.cos(to.lat * r) * Math.sin((from.lng - to.lng) * r / 2) ** 2
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(a)))
}

export function unsuitablePoi(name: string, type: string) {
  return /厕所|公厕|停车场|出入口|加油站|公交站|地铁站|ATM|门牌|充电站/.test(name + type)
}

export function cleanPois(hits: Hit[], radius: number, center?: Point): RawPoi[] {
  const seen = new Set<string>()
  const results: RawPoi[] = []
  for (const hit of hits) {
    const name = textOf(hit?.name)
    const type = textOf(hit?.type)
    if (!name || unsuitablePoi(name, type)) continue
    const coords = readPoint(hit.location)
    if (!coords) continue
    const value = hit.distance
    const supplied = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    // 返回的距离和坐标都必须在圈内，不能用一个很小的数把远点带进会面建议。
    const straight = center ? distanceMeters(center, coords) : undefined
    if (straight !== undefined && !(straight <= radius)) continue
    const distance = supplied ? Number(value) : straight
    if (distance != null && !(distance >= 0 && distance <= radius)) continue
    const id = textOf(hit.id)
    const key = JSON.stringify([name, coords.lng, coords.lat])
    if (seen.has(key) || (id && seen.has('id:' + id))) continue
    seen.add(key)
    if (id) seen.add('id:' + id)
    const address = textOf(hit.address)
    results.push({ name, type, distance, ...coords, ...(address && { address }), ...(!supplied && center && { estimated: true }) })
  }
  // 同名分店要能分开选择和回看。只用返回的地址或坐标区分，不编造分店名称。
  const names = results.map((item) => item.name)
  const reserved = new Set(names)
  results.forEach((item, i) => {
    if (names.indexOf(item.name) === names.lastIndexOf(item.name)) return
    const unique = item.address && !results.some((p, j) => i !== j && names[j] === names[i] && p.address === item.address)
    const coords = item.lng + ', ' + item.lat
    let label = item.name + '（' + (unique ? item.address : coords) + '）'
    // 另一个场所的原名可能恰好是加了地址后的显示名。原名优先，补坐标区分。
    while (reserved.has(label)) label += '（' + coords + '）'
    reserved.add(label)
    item.name = label
  })
  return results
}

export function walkLink(from: Point, to: RawPoi) {
  if (!readPoint(from) || !readPoint(to)) return ''
  const query = new URLSearchParams({
    from: [from.lng, from.lat, '选点中心'].join(','),
    to: [to.lng, to.lat, to.name].join(','),
    mode: 'walk',
    src: 'meetpoint',
    callnative: '1',
  })
  return 'https://uri.amap.com/navigation?' + query
}
