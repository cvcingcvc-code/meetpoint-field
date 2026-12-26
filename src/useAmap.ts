import { useEffect, useRef, useState } from 'react'
import { classify, cleanPois, readPoint, type Hit } from './spatial'
import type { ApiConfig, MicroSpot, Place, Point, Visit } from './types'

type Position = [number, number]
type Status = 'demo' | 'loading' | 'ready' | 'failed'
type Callback<T> = (status: string, result?: T) => void
type Results = { poiList?: { pois?: Hit[] } }
type Address = {
  regeocode?: {
    formattedAddress?: string
    addressComponent?: { city?: unknown; district?: unknown; province?: unknown }
    aois?: { name?: string }[]
  }
}
type Overlay = object
type OverlayClass = new (options: Record<string, unknown>) => Overlay
interface MapView {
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
interface SDK {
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
type Session = { sdk: SDK; map: MapView; satellite?: Overlay }

// 只用于初始化地图视口。地名、区划和场所均从本次高德请求获取。
const initialPoint = { lng: 120.005, lat: 30.289 }
let sequence = 0
const position = (point: Point): Position => [point.lng, point.lat]
function label(value: unknown): string {
  if (Array.isArray(value)) value = value[0]
  return typeof value === 'string' ? value.trim() : ''
}

// SDK 的请求不可直接取消。超时或被下一次选点取代后，旧回调不再写入页面。
function request<T>(start: (cb: Callback<T>) => void, signal: AbortSignal) {
  return new Promise<T | null>((resolve, reject) => {
    function fail() {
      clear()
      reject(new Error('地图服务未响应'))
    }
    function clear() {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', fail)
    }
    const timer = window.setTimeout(fail, 6500)
    if (signal.aborted) return fail()
    signal.addEventListener('abort', fail)
    try {
      start((status, result) => {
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

async function analyze(sdk: SDK, point: Point, signal: AbortSignal, seed?: Hit): Promise<Place> {
  const center = position(point)
  const addressQuery = request<Address>((cb) => {
    new sdk.Geocoder({ extensions: 'all' }).getAddress(center, cb)
  }, signal).catch(() => null)
  const nearby = (radius: number) =>
    request<Results>((cb) => {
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

function badge(text: string, color: string) {
  const el = document.createElement('span')
  el.style.cssText =
    'display:grid;place-items:center;padding:4px 8px;border-radius:18px;border:2px solid white;color:white;font:bold 13px sans-serif;box-shadow:0 2px 8px #102b2544;white-space:nowrap'
  el.style.backgroundColor = color
  el.textContent = text
  return el
}

export function useAmap(
  { amapKey, securityJsCode }: ApiConfig,
  place: Place,
  focus: MicroSpot | undefined,
  visits: Visit[] | null,
  onPlace: (p: Place) => void,
  onNotice: (s: string) => void,
) {
  const mount = useRef<HTMLDivElement>(null)
  const session = useRef<Session | null>(null)
  const active = useRef<AbortController | null>(null)
  const callbacks = useRef({ onPlace, onNotice })
  useEffect(() => {
    callbacks.current = { onPlace, onNotice }
  }, [onPlace, onNotice])
  const [status, setStatus] = useState<Status>(amapKey ? 'loading' : 'demo')
  const [busy, setBusy] = useState(false)
  const [tilt, setTilt] = useState(false)
  const [canTilt, allowTilt] = useState(false)

  async function query(input: Point | string, initial = false) {
    const live = session.current
    if (!live) return
    active.current?.abort()
    const task = new AbortController()
    const { signal } = task
    active.current = task
    setBusy(true)
    try {
      let seed: Hit | undefined
      if (typeof input === 'string') {
        const result = await request<Results>((cb) => {
          new live.sdk.PlaceSearch({ pageSize: 8 }).search(input, cb)
        }, signal)
        if (signal.aborted) return
        seed = result?.poiList?.pois?.find((item) => readPoint(item?.location))
      }
      const point = readPoint(typeof input === 'string' ? seed?.location : input)
      if (!point) {
        callbacks.current.onNotice('没有匹配的高德地点，请加上城市名或换个关键词。')
        return
      }
      const result = await analyze(live.sdk, point, signal, seed)
      if (!signal.aborted) callbacks.current.onPlace(result)
    } catch {
      if (signal.aborted) return
      if (initial) {
        setStatus('failed')
        session.current = null
        live.map.destroy()
        callbacks.current.onNotice('高德查询失败，已切回演示。请检查 Key、安全密钥和域名白名单。')
      } else callbacks.current.onNotice('高德查询超时或失败，已保留原选点。请重试。')
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  useEffect(() => {
    setBusy(false)
    if (!amapKey) {
      setStatus('demo')
      return
    }
    setStatus('loading')
    const callback = `meetpointMapReady${++sequence}` as const
    const host = window as Window & { AMap?: SDK; _AMapSecurityConfig?: { securityJsCode: string } }
    const script = document.createElement('script')
    let pending = true
    function finish() {
      pending = false
      window.clearTimeout(timer)
      Reflect.deleteProperty(host, callback)
      script.onerror = null
      script.remove()
    }
    function fail() {
      if (!pending) return
      finish()
      setStatus('failed')
      callbacks.current.onNotice('高德地图加载失败，已切回演示。请检查网络、Web 端 Key 和安全密钥。')
    }
    const timer = window.setTimeout(fail, 12000)
    script.onerror = fail
    function onReady() {
      if (!pending) return
      const sdk = host.AMap
      if (!sdk) return fail()
      try {
        sdk.plugin(['AMap.Geocoder', 'AMap.PlaceSearch'], () => {
          if (!pending || !mount.current) return
          try {
            const options = { zoom: 15, center: position(initialPoint) }
            let map: MapView
            try {
              map = new sdk.Map(mount.current, {
                ...options,
                viewMode: '3D',
                pitch: 38,
                rotateEnable: true,
                pitchEnable: true,
                showBuildingBlock: true,
              })
              allowTilt(!!map.setPitch)
              setTilt(!!map.setPitch)
            } catch {
              map = new sdk.Map(mount.current, { ...options, viewMode: '2D' })
              allowTilt(false)
              setTilt(false)
            }
            map.on('click', (event) => {
              const point = readPoint(event.lnglat)
              if (point && session.current?.map === map) void query(point)
            })
            finish()
            session.current = { map, sdk }
            setStatus('ready')
            void query(initialPoint, true)
          } catch {
            fail()
          }
        })
      } catch {
        fail()
      }
    }
    // 推迟到下个事件循环，避免 StrictMode 首次挂载加载两份 SDK。
    const start = window.setTimeout(() => {
      host._AMapSecurityConfig = { securityJsCode }
      Reflect.set(host, callback, onReady)
      script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(amapKey)}&callback=${callback}`
      script.async = true
      document.head.appendChild(script)
    }, 0)
    return () => {
      window.clearTimeout(start)
      finish()
      active.current?.abort()
      session.current?.map.destroy()
      session.current = null
      delete host._AMapSecurityConfig
    }
  }, [amapKey, securityJsCode])

  // 只在位置或路线变化时调整视口，保留用户主动缩放、拖拽后的视角。
  const route = visits?.filter((item) => item.source === 'amap' && readPoint(item))
  const routeKey = route?.map((v) => [v.id, v.lng, v.lat, v.reach, v.leads].join(',')).join('|')
  useEffect(() => {
    const live = session.current
    if (!live || status !== 'ready') return
    const { map, sdk } = live
    const overlays: Overlay[] = []
    function mark(p: Point, text: string, color: string) {
      overlays.push(
        new sdk.Marker({ map, position: position(p), anchor: 'center', content: badge(text, color) }),
      )
    }
    if (route) {
      route.forEach((v, index) => {
        const rate = v.reach ? v.leads / v.reach : 0
        mark(v, String(index + 1), rate >= 0.3 ? '#156554' : rate > 0 ? '#b86428' : '#556478')
      })
      if (route.length > 1) {
        overlays.push(
          new sdk.Polyline({
            map,
            path: route.map(position),
            strokeColor: '#156554',
            strokeWeight: 4,
            showDir: true,
          }),
        )
        map.setFitView(overlays, true, [110, 65, 90, 65], 16)
      } else if (route.length) map.setZoomAndCenter(16, position(route[0]), true)
    } else if (place.source === 'amap' && readPoint(place)) {
      overlays.push(
        new sdk.Circle({
          map,
          center: position(place),
          radius: place.radius,
          strokeColor: '#156554',
          strokeWeight: 2,
          strokeOpacity: 0.8,
          fillColor: '#156554',
          fillOpacity: 0.09,
        }),
      )
      const target = readPoint(focus)
      mark(place, '选点', '#156554')
      if (target && focus) mark(target, focus.name, '#b45223')
      map.setZoomAndCenter(target ? 16 : place.radius === 500 ? 15 : 14, position(target ?? place), true)
    }
    return () => {
      if (session.current === live) overlays.forEach((item) => map.remove(item))
    }
  }, [status, place, routeKey, focus?.lng, focus?.lat, focus?.name])

  function zoom(delta: number) {
    const map = session.current?.map
    if (map) map.setZoom(map.getZoom() + delta)
  }
  function layer() {
    const live = session.current
    if (!live) return
    if (live.satellite) {
      live.map.remove(live.satellite)
      live.satellite = undefined
    } else if (live.sdk.TileLayer?.Satellite) {
      live.satellite = new live.sdk.TileLayer.Satellite()
      live.map.add(live.satellite)
    } else callbacks.current.onNotice('当前高德地图不支持卫星图层。')
  }
  return {
    mount,
    status,
    busy,
    zoom,
    layer,
    canTilt,
    tilt,
    switchTilt() {
      const map = session.current?.map
      if (!map?.setPitch) return
      map.setPitch(tilt ? 0 : 38)
      setTilt(!tilt)
    },
    search(q: string) {
      if (q.trim()) void query(q.trim())
    },
    locate(point: Point) {
      void query(point)
    },
  }
}
