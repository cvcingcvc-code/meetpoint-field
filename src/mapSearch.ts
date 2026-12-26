import { readPoint, textOf, type Hit } from './spatial.ts'
import type { Place, Point } from './types'
import { serviceMessages } from './amapCheck.ts'

export type SearchArea = Pick<Place, 'city' | 'district' | 'name'>
export type SearchOption = {
  name: string
  city: string
  district: string
  address: string
  type: string
  location: Point
  conflict: boolean
}

export type SearchPrompt = {
  query: string
  shortened: boolean
  options: SearchOption[]
  initial: boolean
  select: (option?: SearchOption) => void
}

const compact = (s: string) => s.replace(/\s/g, '')
const cityName = (s: string) => compact(s).replace(/市$/, '')
const districtName = (s: string) => compact(s).replace(/[区县]$/, '')

// 关键词不能用猜测的坐标代替。只有用户明确给出城市或选用了演示地标时才限制搜索范围。
export function explicitArea(query: string): SearchArea | undefined {
  const match = /^(上海|杭州|北京|深圳|广州|成都|重庆|天津|南京|武汉|苏州|西安|长沙|厦门|宁波|青岛|[\u4e00-\u9fa5]{2,8}?(?=市(?!场|民)))(?:市(?!场|民))?\s*(.+)$/.exec(query.trim())
  if (!match || match[2] === '市') return
  const [, city, rest] = match
  // “北京路”“南京东路”“苏州河”可能位于另一个城市，不据此限制检索范围。
  if (/^(?:[东西南北中]?路|大道|街道?|河|银行)/.test(rest) && query.trim().startsWith(city + rest)) return
  const sub = /^([^\s]{1,8}?[区县]|徐汇|浦东新区|余杭|西湖|海淀|朝阳)\s*(.+)$/.exec(rest)
  // 园区、社区或校区很可能只是地标的一部分。保留关键词，让高德返回实际行政区。
  if (sub && /(?:园区|开发区|社区|校区|小区|景区|街区|展区|厂区|片区|办公区|服务区)$/.test(sub[1])) {
    return { city, district: '', name: rest }
  }
  return { city, district: sub?.[1] ?? '', name: sub?.[2] ?? rest }
}

export function areaConflict(expected: Pick<SearchArea, 'city' | 'district'>, actual: Pick<SearchArea, 'city' | 'district'>) {
  return !!(
    (expected.city && actual.city && cityName(expected.city) !== cityName(actual.city))
    || (expected.district && actual.district && districtName(expected.district) !== districtName(actual.district))
  )
}

export function hitArea(hit: Hit) {
  const province = textOf(hit?.pname) || textOf(hit?.province)
  const city = textOf(hit?.cityname) || textOf(hit?.city) || (/^(上海|北京|重庆|天津)市?$/.test(province) ? province : '')
  return { city, district: textOf(hit?.adname) || textOf(hit?.district) }
}

export function searchOptions(hits: Hit[], area?: SearchArea, preferredCity = ''): SearchOption[] {
  const seen = new Set<string>()
  const options: SearchOption[] = []
  for (const hit of hits) {
    const location = readPoint(hit?.location)
    const name = textOf(hit?.name)
    if (!location || !name) continue
    const id = JSON.stringify([name, location.lng, location.lat])
    if (seen.has(id)) continue
    seen.add(id)
    const { city, district } = hitArea(hit)
    const preferred = preferredCity === '未知城市' ? '' : preferredCity
    const conflict = areaConflict(area ?? { city: preferred, district: '' }, { city, district })
    options.push({ name, location, city, district, address: textOf(hit.address), type: textOf(hit.type), conflict })
  }
  // 只影响显示顺序。异地同名、同城不同门店和不同入口都保留给人核对。
  function rank(option: SearchOption) {
    const target = area?.city || preferredCity
    return (option.conflict ? -20 : 0)
      + (target && cityName(target) === cityName(option.city) ? 5 : 0)
      + (area?.district && districtName(area.district) === districtName(option.district) ? 3 : 0)
      + (area?.name && compact(option.name) === compact(area.name) ? 2 : 0)
  }
  return options.sort((a, b) => rank(b) - rank(a))
}

export function needsChoice(options: SearchOption[], expected?: SearchArea, query = '') {
  if (options.length !== 1) return options.length > 1
  const only = options[0]
  if (only.conflict) return true
  // 地标名可能只是商铺、停车场或入口名称的一部分。仅允许准确名称及明确城市前缀直接选中。
  const keyword = compact(expected?.name || query).toLowerCase()
  const actual = compact(only.name).toLowerCase()
  if (!keyword || actual === keyword) return false
  const city = cityName(expected?.city || '')
  return !city || (actual !== city + keyword && actual !== city + '市' + keyword)
}

export function askForPlace(
  query: string,
  options: SearchOption[],
  initial: boolean,
  signal: AbortSignal,
  display: (prompt: SearchPrompt | null) => void,
  shortened = false,
) {
  return new Promise<SearchOption | undefined>((resolve) => {
    let done = false
    const cancel = () => select()
    function select(option?: SearchOption) {
      if (done || (option && !options.includes(option))) return
      done = true
      signal.removeEventListener('abort', cancel)
      display(null)
      resolve(option)
    }
    if (signal.aborted) return resolve(undefined)
    signal.addEventListener('abort', cancel, { once: true })
    display({ query, options, initial, select, shortened })
  })
}

// 只映射已知状态，不把第三方原始响应、URL 或配置串显示到页面或日志中。
const serviceCodes = new Map<string, keyof typeof serviceMessages>([
  ['10001', 'INVALID_USER_KEY'], ['10002', 'SERVICE_NOT_AVAILABLE'], ['10003', 'USER_DAILY_QUERY_OVER_LIMIT'],
  ['10006', 'INVALID_USER_DOMAIN'], ['10007', 'INVALID_USER_SIGNATURE'],
  ['10008', 'INVALID_USER_SCODE'], ['10009', 'USERKEY_PLAT_NOMATCH'],
])
export class MapIssue extends Error {}

export function serviceIssue(result: unknown) {
  const item = typeof result === 'object' && result ? result as { info?: unknown; infocode?: unknown } : undefined
  const info = textOf(item ? item.info : result).toUpperCase()
  const raw = item ? item.infocode : result
  const code = typeof raw === 'string' || typeof raw === 'number' ? serviceCodes.get(String(raw)) : undefined
  const key = Object.prototype.hasOwnProperty.call(serviceMessages, info) ? info as keyof typeof serviceMessages : code
  return key ? new MapIssue(serviceMessages[key]) : undefined
}
