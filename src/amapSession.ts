import type { Address, Callback, MapView, Overlay, Position, Results, SDK, loadAmap } from './amapLoader'
import type { createPlaceQuery } from './location'
import type { Hit } from './spatial'
import type { ApiConfig, Place, Point } from './types'

export type MapStatus = 'demo' | 'loading' | 'ready' | 'failed'

// 首查会切换计划来源，期间不能开始编辑目标。普通查询可由打开计划或日报取消。
export function mapAvailability(status: MapStatus, busy: boolean, source: Place['source']) {
  const connecting = status === 'loading' || (status === 'ready' && source !== 'amap')
  return { connecting, disabled: connecting || busy }
}

export type MapSession = {
  sdk: SDK
  map: MapView
  canTilt: boolean
  satellite?: Overlay
  query: (input: Point | string, onLocated?: (place: Place) => void) => Promise<void>
}

type Spatial = Pick<typeof import('./spatial'), 'classify' | 'cleanPois' | 'readPoint'>
type MapServices = {
  loadAmap: typeof loadAmap
  spatial: Spatial
  queries: ReturnType<typeof createPlaceQuery>
}
export type MapCallbacks = {
  onInitial: (place: Place) => void
  onPlace: (place: Place) => void
  onNotice: (message: string) => void
}
type MapEvents = MapCallbacks & {
  onSession: (session: MapSession | null) => void
  onStatus: (status: MapStatus) => void
  onBusy: (busy: boolean) => void
}

// 只用于初始化地图视口。地名、区划和场所均从本次高德请求获取。
const initialPoint = { lng: 120.005, lat: 30.289 }
export const position = (point: Point): Position => [point.lng, point.lat]
function label(value: unknown): string {
  if (Array.isArray(value)) value = value[0]
  return typeof value === 'string' ? value.trim() : ''
}

// SDK 的请求不可直接取消。超时或被下一次选点取代后，旧回调不再写入页面。
function request<T>(host: Window, start: (cb: Callback<T>) => void, signal: AbortSignal) {
  return new Promise<T | null>((resolve, reject) => {
    let pending = true
    function fail() {
      if (!pending) return
      clear()
      reject(new Error('地图服务未响应'))
    }
    function clear() {
      pending = false
      host.clearTimeout(timer)
      signal.removeEventListener('abort', fail)
    }
    const timer = host.setTimeout(fail, 6500)
    if (signal.aborted) return fail()
    signal.addEventListener('abort', fail)
    try {
      start((status, result) => {
        if (!pending) return
        if (status === 'no_data') {
          clear()
          resolve(null)
        } else if (status === 'complete' && result) {
          clear()
          resolve(result)
        } else fail()
      })
    } catch {
      fail()
    }
  })
}

async function analyze(
  sdk: SDK,
  point: Point,
  signal: AbortSignal,
  host: Window,
  { cleanPois, classify }: Spatial,
  seed?: Hit,
): Promise<Place> {
  const center = position(point)
  const addressQuery = request<Address>(host, (cb) => {
    new sdk.Geocoder({ extensions: 'all' }).getAddress(center, cb)
  }, signal).catch(() => null)
  const nearby = (radius: number) =>
    request<Results>(host, (cb) => {
      // 限定到餐饮、购物、生活服务、商务住宅、科教、公司企业，避免空关键词返回无关交通设施。
      const search = new sdk.PlaceSearch({ pageSize: 25, type: '050000|060000|070000|120000|140000|170000' })
      search.searchNearBy('', center, radius, cb)
    }, signal).then((result) => result?.poiList?.pois ?? [])

  let radius = 500
  const warnings: string[] = []
  let rawPois: Place['rawPois'] = []
  let failed = false
  try {
    const hits = await nearby(500)
    rawPois = cleanPois(hits, 500)
    if (rawPois.length < 5) {
      const outer = await nearby(1000)
      rawPois = cleanPois([...hits, ...outer], 1000)
      radius = 1000
      warnings.push('500 米内样本不足 5 个，已扩大至 1 公里')
    }
  } catch {
    failed = true
    warnings.push(rawPois.length ? '扩大范围失败，仅展示 500 米内样本' : '周边查询失败，请检查高德配置或重试')
  }
  const geo = (await addressQuery)?.regeocode
  if (failed && !geo && !rawPois.length) throw new Error('地图服务未响应')
  const component = geo?.addressComponent
  const city = label(component?.city) || label(component?.province)
  const district = label(component?.district)
  if (!district || !city) warnings.push('区划信息不完整，请核对位置')
  if (!failed && !rawPois.length) warnings.push('暂无可核实的周边场所，请换个选点')
  const address = label(geo?.formattedAddress) || label(seed?.address)
  const name =
    label(seed?.name) ||
    label(geo?.aois?.[0]?.name) ||
    address ||
    `${point.lng.toFixed(5)}, ${point.lat.toFixed(5)}`
  const poIs = classify(rawPois)
  return {
    id: `amap-${point.lng}-${point.lat}`,
    source: 'amap',
    x: 50,
    y: 50,
    ...point,
    name,
    address,
    district: district || '未分区',
    city: city || '未知城市',
    type: label(seed?.type) || poIs[0]?.label || '地图选点',
    rawPois,
    poIs,
    radius,
    queriedAt: new Date().toTimeString().slice(0, 5),
    warning: warnings.join('。') || undefined,
  }
}

// 一次连接拥有自己的加载器、首查、地图实例和回调。首查完成前不向界面暴露查询入口。
export function connectAmap(
  config: Pick<ApiConfig, 'amapKey' | 'securityJsCode'>,
  mount: HTMLElement,
  { loadAmap, spatial, queries }: MapServices,
  events: MapEvents,
  host: Window = window,
) {
  const first = new AbortController()
  let map: MapView | undefined
  let dispose: (() => void) | undefined

  function destroy() {
    if (first.signal.aborted) return
    first.abort()
    queries.cancel()
    events.onSession(null)
    events.onBusy(false)
    dispose?.()
    try {
      map?.destroy()
    } catch {
      // 即使 SDK 清理异常，也不能让旧底图遮住演示地图。
      mount.replaceChildren()
    }
  }

  function fallback(message?: string) {
    if (first.signal.aborted) return
    destroy()
    events.onStatus(message ? 'failed' : 'demo')
    if (message) events.onNotice(message)
  }

  async function connect(sdk: SDK) {
    if (first.signal.aborted) return
    try {
      const options = { zoom: 15, center: position(initialPoint) }
      let canTilt = false
      try {
        map = new sdk.Map(mount, {
          ...options,
          viewMode: '3D',
          pitch: 38,
          rotateEnable: true,
          pitchEnable: true,
          showBuildingBlock: true,
        })
        canTilt = !!map.setPitch
      } catch {
        map = new sdk.Map(mount, { ...options, viewMode: '2D' })
      }
      events.onBusy(true)
      const initial = await analyze(sdk, initialPoint, first.signal, host, spatial)
      if (first.signal.aborted) return
      const query: MapSession['query'] = async (input, onLocated) => {
        if (first.signal.aborted) return
        await queries.run(
          async (signal) => {
            let seed: Hit | undefined
            if (typeof input === 'string') {
              const result = await request<Results>(host, (cb) => {
                new sdk.PlaceSearch({ pageSize: 8 }).search(input, cb)
              }, signal)
              if (signal.aborted) return
              seed = result?.poiList?.pois?.find((item) => spatial.readPoint(item?.location))
            }
            const point = spatial.readPoint(typeof input === 'string' ? seed?.location : input)
            if (!point) {
              events.onNotice('没有匹配的高德地点，请加上城市名或换个关键词。')
              return
            }
            return analyze(sdk, point, signal, host, spatial, seed)
          },
          onLocated ?? events.onPlace,
          () => events.onNotice('高德查询超时或失败，已保留原选点。请重试。'),
        )
      }
      map.on('click', (event) => {
        const point = spatial.readPoint(event.lnglat)
        if (point) void query(point)
      })
      events.onSession({ map, sdk, canTilt, query })
      events.onInitial(initial)
      events.onStatus('ready')
      events.onBusy(false)
    } catch {
      fallback('高德地图初始化或首次查询失败，已切回演示。请检查网络、Key、安全密钥和域名白名单。')
    }
  }

  // 留空、缺项和不支持的协议会同步回退，不能再覆盖为连接中。
  dispose = loadAmap(config, connect, fallback, host)
  if (dispose) events.onStatus('loading')
  return destroy
}
