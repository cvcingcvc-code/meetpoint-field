import type { Hit } from './spatial'
import type { ApiConfig } from './types'
import { connectionErrors } from './amapCheck.ts'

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
  on(event: 'click' | 'complete', cb: (event: { lnglat?: Hit['location'] }) => void): void
  off?(event: 'click' | 'complete', cb: (event: { lnglat?: Hit['location'] }) => void): void
  getCenter?(): Hit['location']
  getViewMode?(): string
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
  PlaceSearch: new (options: { pageSize: number; type?: string; city?: string; citylimit?: boolean }) => {
    search(keyword: string, cb: Callback<Results>): void
    searchNearBy(keyword: string, point: Position, radius: number, cb: Callback<Results>): void
  }
}

type Host = Window & { AMap?: SDK; _AMapSecurityConfig?: { securityJsCode: string } }
let sequence = 0

type MapConfig = Partial<Pick<ApiConfig, 'amapKey' | 'securityJsCode'>>

export function amapConfigIssue(config: MapConfig) {
  const key = config.amapKey?.trim()
  const code = config.securityJsCode?.trim()
  if (key && !code) return '还缺配套的安全密钥 securityJsCode，请在高德控制台同一条 Web 端 Key 下查看。'
  if (!key && code) return '还缺高德 Web 端（JS API）Key，请与这条安全密钥配对填写。'
  if (key && key === code) return '两个输入框不能填同一个值。请检查 Web 端 Key 和配套的安全密钥。'
  return ''
}

// 空配置直接使用演示。只有两项齐全且页面由 HTTP(S) 提供时才接触 SDK。
export function loadAmap(
  config: MapConfig,
  onReady: (sdk: SDK) => void,
  onFallback: (message?: string) => void,
  host: Host = window,
) {
  const key = config.amapKey?.trim()
  const code = config.securityJsCode?.trim()
  const problem = amapConfigIssue(config)
  if (!key || !code || problem) {
    onFallback(problem ? '高德配置不完整，已使用演示。' + problem : undefined)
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
  let stage: 'script' | 'sdk' | 'plugins' = 'script'
  function finish() {
    pending = false
    host.clearTimeout(start)
    host.clearTimeout(timer)
    Reflect.deleteProperty(host, callback)
    if (script) {
      script.onerror = null
      script.onload = null
      script.remove()
      script = undefined
    }
  }
  function dispose() {
    if (pending) finish()
    if (host._AMapSecurityConfig === security) delete host._AMapSecurityConfig
  }
  function fail(timeout = false) {
    if (!pending) return
    dispose()
    onFallback(connectionErrors[timeout && stage === 'script' ? 'timeout' : stage])
  }
  function onLoad() {
    // 重复的全局回调不能并发发起两轮插件加载。
    if (!pending || stage === 'plugins') return
    stage = 'sdk'
    const sdk = host.AMap
    if (!sdk || typeof sdk.plugin !== 'function') return fail()
    try {
      stage = 'plugins'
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

  const timer = host.setTimeout(() => fail(true), 12000)
  // 推迟到下个事件循环，避免 StrictMode 首次挂载加载两份 SDK。
  const start = host.setTimeout(() => {
    if (!pending) return
    try {
      script = host.document.createElement('script')
      script.onerror = () => fail()
      script.onload = () => { if (stage === 'script') stage = 'sdk' }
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
