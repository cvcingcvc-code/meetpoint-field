import type { BaseStatus, MapStatus } from './amapSession'
import type { Place } from './types'

// 只允许固定文案进入诊断，不能转发 SDK 原始响应、搜索词、地址或配置。
export const connectionErrors = {
  script: '高德脚本加载失败，已切回演示。请先检查网络或浏览器是否拦截 webapi.amap.com。此时无法判断密钥是否有效。',
  timeout: '高德脚本加载超时，已切回演示。请检查网络后重试。此时无法判断密钥是否有效。',
  sdk: '高德脚本已返回，但地图接口没有就绪。请检查 Web 端 Key 和域名白名单。已切回演示。',
  plugins: '高德地图接口已返回，地点检索或逆地理插件加载失败。请检查网络和服务权限。已切回演示。',
  search: '高德地点首次查询失败，已切回演示。请检查地点检索服务或稍后重试。',
  empty: '高德没有找到这个地点，已保留演示选点。请换一个地标后重试。',
  map: '高德已返回地点，但底图初始化失败。请检查浏览器图形加速或换用新版浏览器。已切回演示。',
  area: '高德已定位，周边与地址首次查询失败，已切回演示。请检查网络和服务权限后重试。',
  rebuild: '高德视图重建失败，已切回演示。请重新连接。',
  cancelled: '已取消地点选择，保留原演示点。',
  conflict: '搜索地点与返回的行政区不一致，请补充城市、区名或具体地址重试。',
} as const

export const serviceMessages = {
  INVALID_USER_KEY: '高德未接受 Web 端 Key，请核对应用及启用状态。',
  USERKEY_PLAT_NOMATCH: '请核对 Key 是否属于 Web 端（JS API）。',
  INVALID_USER_DOMAIN: '当前主机不在高德域名白名单内，请核对实际访问域名。',
  INVALID_USER_SCODE: '请核对 Web 端 Key 与安全密钥是否属于同一条配置。',
  INVALID_USER_SIGNATURE: '高德未通过签名校验，请核对应用的安全配置。',
  USER_DAILY_QUERY_OVER_LIMIT: '高德当天的查询额度已用完，请在控制台核对。',
  CUQPS_HAS_EXCEEDED_THE_LIMIT: '高德查询过于频繁，请稍后再试。',
  SERVICE_NOT_AVAILABLE: '请在高德控制台核对当前服务权限。',
} as const

const allowed = new Set<string>([...Object.values(connectionErrors), ...Object.values(serviceMessages)])

export function mapCheck(status: MapStatus, base: BaseStatus, place: Place, failure: string) {
  if (status === 'demo') return ''
  if (status === 'loading') return '连接中，请等待地点查询结束。'
  if (status === 'failed') return allowed.has(failure) ? failure : '高德连接未完成，已切回演示。'
  if (place.source !== 'amap') return '正在更新高德选点。'
  const view = { loading: '底图加载中', delayed: '底图未就绪，可重载底图', complete: '底图已报告加载完成，请目视核对道路' }
  const area = place.districtVerified ? '已核对区划' : '区划待核对'
  const samples = place.rawPois.length
  const count = place.nearbyFailed && !samples ? '周边查询失败'
    : (place.radius === 1000 ? '1 公里' : '500 米') + '内 ' + samples + ' 个可用样本' + (place.nearbyFailed ? '，扩圈失败' : '')
  const center = place.lookup === 'keyword' ? '地点检索已返回' : place.lookup === 'coordinate' ? '坐标选点' : '已有选点'
  const geo = place.geocode === 'returned' ? '逆地理已返回' : place.geocode === 'failed'
    ? '逆地理失败' : place.geocode === 'empty' ? '逆地理无结果' : '逆地理状态待核对'
  return ['SDK 与插件已就绪', center, geo, area, count, view[base]].join(' · ')
}
