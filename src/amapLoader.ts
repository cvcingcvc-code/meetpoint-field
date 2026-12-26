import type { Hit } from './spatial'
import type { ApiConfig } from './types'

export type Position = [number, number]
export type Callback<T> = (status: string, result?: T) => void
export type Results = { poiList?: { pois?: Hit[] } }
export type Address = {
  regeocode?: {
    formattedAddress?: string
    addressComponent?: { city?: unknown; district?: unknown; province?: unknown }
    aois?: { name?: string }[]
  }
}
export type Overlay = object
type OverlayClass = new (options: Record<string, unknown>) => Overlay
export interface MapView {
  on(event: 'click', cb: (event: { lnglat?: Hit['location'] }) => void): void
  setZoomAndCenter(zoom: number, position: Position, immediate: boolean): void
  setPitch?(angle: number): void
  getZoom(): number
  setZoom(zoom: number): void
  setFitView(overlays: Overlay[], immediate: boolean, padding: number[], maxZoom: number): void
  add(item: Overlay): void
  remove(item: Overlay): void
  destroy(): void
}
export interface SDK {
  Map: new (element: HTMLElement, options: Record<string, unknown>) => MapView
  Marker: OverlayClass
  Circle: OverlayClass
  Polyline: OverlayClass
  TileLayer?: { Satellite?: new () => Overlay }
  plugin(plugins: string[], callback: () => void): void
  Geocoder: new (options: { extensions: string }) => {
    getAddress(point: Position, cb: Callback<Address>): void
  }
  PlaceSearch: new (options: { pageSize: number; type?: string }) => {
    search(keyword: string, cb: Callback<Results>): void
    searchNearBy(keyword: string, point: Position, radius: number, cb: Callback<Results>): void
  }
}

type Host = Window & { AMap?: SDK; _AMapSecurityConfig?: { securityJsCode: string } }
let sequence = 0

// 空配置直接使用演示。只有两项齐全且页面由 HTTP(S) 提供时才接触 SDK。
export function loadAmap(
  config: Partial<Pick<ApiConfig, 'amapKey' | 'securityJsCode'>>,
  onReady: (sdk: SDK) => void,
  onFallback: (message?: string) => void,
  host: Host = window,
) {
  const key = config.amapKey?.trim()
  const code = config.securityJsCode?.trim()
  if (!key || !code) {
    onFallback(key || code ? '高德配置不完整，已使用演示。请同时填写 Web 端 Key 和安全密钥。' : undefined)
    return
  }
  if (host.location.protocol !== 'https:' && host.location.protocol !== 'http:') {
    onFallback('当前页面使用演示地图。连接高德请通过已加入白名单的 HTTP(S) 地址打开。')
    return
  }

  const callback = `meetpointMapReady${++sequence}`
  const security = { securityJsCode: code }
  let script: HTMLScriptElement | undefined
  let pending = true
  function finish() {
    pending = false
    host.clearTimeout(start)
    host.clearTimeout(timer)
    Reflect.deleteProperty(host, callback)
    if (script) {
      script.onerror = null
      script.remove()
      script = undefined
    }
  }
  function dispose() {
    if (pending) finish()
    if (host._AMapSecurityConfig === security) delete host._AMapSecurityConfig
  }
  function fail() {
    if (!pending) return
    dispose()
    onFallback('高德地图加载失败，已切回演示。请检查网络、Web 端 Key、安全密钥和域名白名单。')
  }
  function onLoad() {
    if (!pending) return
    const sdk = host.AMap
    if (!sdk) return fail()
    try {
      sdk.plugin(['AMap.Geocoder', 'AMap.PlaceSearch'], () => {
        if (!pending) return
        if (typeof sdk.Geocoder !== 'function' || typeof sdk.PlaceSearch !== 'function') return fail()
        finish()
        onReady(sdk)
      })
    } catch {
      fail()
    }
  }

  const timer = host.setTimeout(fail, 12000)
  // 推迟到下个事件循环，避免 StrictMode 首次挂载加载两份 SDK。
  const start = host.setTimeout(() => {
    if (!pending) return
    try {
      script = host.document.createElement('script')
      script.onerror = fail
      host._AMapSecurityConfig = security
      Reflect.set(host, callback, onLoad)
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&callback=${callback}`
      script.async = true
      host.document.head.appendChild(script)
    } catch {
      fail()
    }
  }, 0)
  return dispose
}
