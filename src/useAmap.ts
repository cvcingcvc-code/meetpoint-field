import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { loadAmap } from './amapLoader'
import { drawAmapOverlays } from './amapOverlays'
import { connectAmap, position, type BaseStatus, type MapCallbacks, type MapSession, type MapStatus } from './amapSession'
import { createPlaceQuery } from './location'
import type { SearchPrompt } from './mapSearch'
import { placeKeyword } from './data'
import * as spatial from './spatial'
import { markerStatus } from './visits'
import type { ApiConfig, MicroSpot, Place, Point, Visit } from './types'

const { readPoint } = spatial

export function useAmap(
  { amapKey, securityJsCode }: ApiConfig,
  place: Place,
  focus: MicroSpot | undefined,
  visits: Visit[] | null,
  panRequest: number,
  handlers: MapCallbacks & { onSpot: (name: string) => void },
  spots: MicroSpot[],
  customQuery = '',
  selectedName?: string,
) {
  const mount = useRef<HTMLDivElement>(null)
  const [live, setLive] = useState<MapSession | null>(null)
  const lastFrame = useRef('')
  const callbacks = useRef(handlers)
  useLayoutEffect(() => {
    callbacks.current = handlers
  }, [handlers])
  const [status, setStatus] = useState<MapStatus>('demo')
  const [basemap, setBasemap] = useState<BaseStatus>('loading')
  const [picker, showPicker] = useState<SearchPrompt | null>(null)
  const [failure, setFailure] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [queries] = useState(() => createPlaceQuery(setBusy))
  const city = useRef(place.city)
  useLayoutEffect(() => { city.current = place.city }, [place.city])

  // 配置变更时立即撤销旧连接，阻止旧首查在演示选点恢复后写回。
  useLayoutEffect(() => {
    if (!mount.current) return
    return connectAmap(
      { amapKey, securityJsCode },
      mount.current,
      // 只在连接瞬间读取演示地点，后续换点不会重新加载 SDK。
      {
        loadAmap, spatial, queries,
        initialTarget: customQuery || (place.source === 'demo' ? placeKeyword(place) : { lng: place.lng, lat: place.lat }),
        initialArea: !customQuery && place.source === 'demo' ? place : undefined,
        preferredCity: () => city.current,
      },
      {
        onCandidates: showPicker,
        onSession(next) {
          if (!next) lastFrame.current = ''
          setLive(next)
        },
        onStatus(next, reason) {
          setStatus(next)
          setFailure(reason ?? '')
        },
        onBusy: setBusy,
        onBasemap: setBasemap,
        onInitial: (next) => callbacks.current.onInitial(next),
        onPlace: (next) => callbacks.current.onPlace(next),
        onNotice: (message) => callbacks.current.onNotice(message),
      },
    )
  }, [amapKey, securityJsCode, queries, attempt, customQuery])

  // 只在位置或路线变化时调整视口，保留用户主动缩放、拖拽后的视角。
  const route = useMemo(
    () => visits
      ?.filter((item) => item.source === 'amap' && readPoint(item))
      .map((item) => ({ point: position(item), status: markerStatus(item) })),
    [visits],
  )
  const routeKey = JSON.stringify(route)
  useEffect(() => {
    if (!live || status !== 'ready' || route?.length === 0) return
    if (!route && (place.source !== 'amap' || !readPoint(place))) return
    const target = readPoint(focus)
    // 重建视图和本地产品切换可以更新标记，但只有主动定位或切换路线才移动视口。
    const frame = routeKey ?? place.id + '/' + panRequest
    const clear = drawAmapOverlays(
      live,
      route ?? {
        center: position(place),
        radius: place.radius,
        focus: target && focus ? { point: position(target), name: focus.name } : undefined,
        options: spots.flatMap((spot, i) => {
          const point = readPoint(spot)
          return point ? [{ name: spot.name, point: position(point), index: i + 1 }] : []
        }),
        selected: selectedName,
        select: (name) => callbacks.current.onSpot(name),
      },
      (message) => callbacks.current.onNotice(message),
      document,
      lastFrame.current !== frame,
    )
    if (clear) lastFrame.current = frame
    live.clearOverlays = clear
    return () => {
      clear?.()
      live.clearOverlays = undefined
    }
  }, [live, status, place, routeKey, panRequest, focus?.lng, focus?.lat, focus?.name, spots, selectedName])

  function zoom(delta: number) {
    const map = live?.map
    try {
      if (map) map.setZoom(map.getZoom() + delta)
    } catch {
      callbacks.current.onNotice('缩放失败，请稍后重试。')
    }
  }
  function layer() {
    if (!live) return
    try {
      if (live.satellite) {
        live.map.remove(live.satellite)
        live.satellite = undefined
      } else if (live.sdk.TileLayer?.Satellite) {
        const next = new live.sdk.TileLayer.Satellite()
        live.map.add(next)
        live.satellite = next
      } else callbacks.current.onNotice('当前高德地图不支持卫星图层。')
    } catch {
      callbacks.current.onNotice('卫星图层切换失败，已保留当前位置。')
    }
  }
  return {
    mount,
    status,
    basemap,
    retryView: () => live?.retryView(),
    picker,
    failure,
    retry: () => setAttempt((n) => n + 1),
    busy,
    zoom,
    layer,
    canTilt: !!live?.canTilt,
    tilt: !!live?.tilt,
    switchTilt() {
      live?.switchView()
    },
    search(q: string) {
      if (q.trim()) void live?.query(q.trim())
    },
    cancelQuery: queries.cancel,
    locate(center: Point, onLocated: (place: Place) => void) {
      void live?.query(center, onLocated)
    },
  }
}
