import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { loadAmap } from './amapLoader'
import { drawAmapOverlays } from './amapOverlays'
import { connectAmap, position, type MapCallbacks, type MapSession, type MapStatus } from './amapSession'
import { createPlaceQuery } from './location'
import * as spatial from './spatial'
import { markerStatus } from './visits'
import type { ApiConfig, MicroSpot, Place, Point, Visit } from './types'

const { readPoint } = spatial

export function useAmap(
  { amapKey, securityJsCode }: ApiConfig,
  place: Place,
  focus: MicroSpot | undefined,
  visits: Visit[] | null,
  handlers: MapCallbacks,
) {
  const mount = useRef<HTMLDivElement>(null)
  const session = useRef<MapSession | null>(null)
  const callbacks = useRef(handlers)
  useLayoutEffect(() => {
    callbacks.current = handlers
  }, [handlers])
  const [status, setStatus] = useState<MapStatus>('demo')
  const [busy, setBusy] = useState(false)
  const [queries] = useState(() => createPlaceQuery(setBusy))
  const [tilt, setTilt] = useState(false)
  const [canTilt, allowTilt] = useState(false)

  // 配置变更时立即撤销旧连接，阻止旧首查在演示选点恢复后写回。
  useLayoutEffect(() => {
    if (!mount.current) return
    return connectAmap(
      { amapKey, securityJsCode },
      mount.current,
      { loadAmap, spatial, queries },
      {
        onSession(live) {
          session.current = live
          allowTilt(!!live?.canTilt)
          setTilt(!!live?.canTilt)
        },
        onStatus: setStatus,
        onBusy: setBusy,
        onInitial: (next) => callbacks.current.onInitial(next),
        onPlace: (next) => callbacks.current.onPlace(next),
        onNotice: (message) => callbacks.current.onNotice(message),
      },
    )
  }, [amapKey, securityJsCode, queries])

  // 只在位置或路线变化时调整视口，保留用户主动缩放、拖拽后的视角。
  const route = visits
    ?.filter((item) => item.source === 'amap' && readPoint(item))
    .map((item) => ({ point: position(item), status: markerStatus(item) }))
  const routeKey = JSON.stringify(route)
  useEffect(() => {
    const live = session.current
    if (!live || status !== 'ready') return
    if (!route && (place.source !== 'amap' || !readPoint(place))) return
    const target = readPoint(focus)
    const clear = drawAmapOverlays(
      live,
      route ?? {
        center: position(place),
        radius: place.radius,
        focus: target && focus ? { point: position(target), name: focus.name } : undefined,
      },
      (message) => callbacks.current.onNotice(message),
    )
    return () => {
      if (session.current === live) clear?.()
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
      if (q.trim()) void session.current?.query(q.trim())
    },
    cancelQuery: queries.cancel,
    locate(center: Point, onLocated: (place: Place) => void) {
      void session.current?.query(center, onLocated)
    },
  }
}
