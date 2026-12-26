import type { Poi, RawPoi, Point } from './types'

const kinds: [RegExp, string, string][] = [
  [/展览|会展|展厅|展馆/, '会展', '#976a31'],
  [/咖啡|茶饮|奶茶/, '咖啡茶饮', '#ae602c'],
  [/高校|大学|学院|研究院|科研|实验室|图书馆/, '高校科研', '#4669a6'],
  [/产业园|科技园|办公|写字楼|商务楼|公司企业|孵化/, '办公园区', '#156554'],
  [/商场|商圈|购物|商业街|百货/, '商场购物', '#985970'],
  [/生活服务|便利店|超市/, '生活服务', '#406978'],
  [/社区|住宅|小区|公寓/, '社区住宅', '#568154'],
  [/餐厅|餐饮|饭店|小吃/, '餐饮', '#bb623c'],
]
export function classify(points: RawPoi[]): Poi[] {
  const categories = new Map<string, Poi>()
  for (const point of points) {
    const [, label, color] = kinds.find(([re]) => re.test(point.type)) ??
      kinds.find(([re]) => re.test(point.name)) ?? [null, '其他', '#73807f']
    const entry = categories.get(label) || { label, count: 0, color }
    entry.count++
    categories.set(label, entry)
  }
  return [...categories.values()].sort((a, b) => b.count - a.count)
}

type SDKPoint = { lng?: number; lat?: number; getLng?: () => number; getLat?: () => number }
export function readPoint(p?: SDKPoint): Point | null {
  const lng = p?.getLng?.() ?? p?.lng
  const lat = p?.getLat?.() ?? p?.lat
  if (typeof lng !== 'number' || typeof lat !== 'number' || !(Math.abs(lng) <= 180 && Math.abs(lat) <= 90))
    return null
  return { lng, lat }
}
export type Hit = {
  name?: string
  type?: string
  address?: string
  distance?: string | number
  location?: SDKPoint
}
export function cleanPois(hits: Hit[], radius: number): RawPoi[] {
  const seen = new Set<string>()
  const results: RawPoi[] = []
  for (const hit of hits) {
    const name = hit?.name?.trim()
    const type = String(hit?.type || '')
    if (
      !name ||
      seen.has(name) ||
      /厕所|停车场|出入口|加油站|公交站|地铁站|ATM|门牌|充电站/.test(name + type)
    )
      continue
    const coords = readPoint(hit.location)
    const distance = hit.distance == null || hit.distance === '' ? undefined : Number(hit.distance)
    if (!coords || (distance != null && !(distance >= 0 && distance <= radius))) continue
    seen.add(name)
    results.push({ name, type, distance, ...coords })
  }
  return results
}

export function walkLink(from: Point, to: RawPoi) {
  if (!readPoint(to)) return ''
  const query = new URLSearchParams({
    from: [from.lng, from.lat, '选点中心'].join(','),
    to: [to.lng, to.lat, to.name].join(','),
    mode: 'walk',
    src: 'meetpoint',
    callnative: '1',
  })
  return 'https://uri.amap.com/navigation?' + query
}
