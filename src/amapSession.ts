import type { Address, Callback, MapView, Overlay, Position, Results, SDK, loadAmap } from './amapLoader'
import type { createPlaceQuery } from './location'
import { areaConflict, askForPlace, explicitArea, hitArea, MapIssue, needsChoice, searchOptions, serviceIssue,
  type SearchArea, type SearchOption, type SearchPrompt } from './mapSearch.ts'
import { textOf as label, type Hit } from './spatial.ts'
import type { ApiConfig, Place, Point } from './types'
import { connectionErrors } from './amapCheck.ts'

export type MapStatus = 'demo' | 'loading' | 'ready' | 'failed'
export type BaseStatus = 'loading' | 'delayed' | 'complete'

// 首查会切换计划来源，期间不能开始编辑目标。普通查询可由打开计划或日报取消。
export function mapAvailability(status: MapStatus, busy: boolean, source: Place['source']) {
  const connecting = status === 'loading' || (status === 'ready' && source !== 'amap')
  return { connecting, disabled: connecting || busy }
}

export type MapSession = {
  sdk: SDK
  map: MapView
  canTilt: boolean
  tilt: boolean
  switchView: () => void
  retryView: () => void
  clearOverlays?: () => void
  satellite?: Overlay
  query: (input: Point | string, onLocated?: (place: Place) => void) => Promise<void>
}

type Spatial = Pick<typeof import('./spatial'), 'classify' | 'cleanPois' | 'readPoint'>
type MapServices = {
  loadAmap: typeof loadAmap
  spatial: Spatial
  queries: ReturnType<typeof createPlaceQuery>
  initialTarget: Point | string
  initialArea?: SearchArea
  preferredCity?: () => string
}
export type MapCallbacks = {
  onInitial: (place: Place) => void
  onPlace: (place: Place) => void
  onNotice: (message: string) => void
}
type MapEvents = MapCallbacks & {
  onSession: (session: MapSession | null) => void
  onStatus: (status: MapStatus, reason?: string) => void
  onBusy: (busy: boolean) => void
  onBasemap?: (status: BaseStatus) => void
  onCandidates: (prompt: SearchPrompt | null) => void
}

const nearbyTypes = '050000|060000|070000|120000|140000|170000'
const innerRadius = 500
const outerRadius = 1000
const sampleGoal = 5
const cacheMs = 45_000
const cacheLimit = 16
const clickDelay = 220

// 关键词带有搜索返回的名称，不能与同坐标的逆地理名称混用。坐标不做舍入。
function queryKey(input: Point | string) {
  const target = typeof input === 'string' ? ['search', input] : ['point', input.lng, input.lat]
  return JSON.stringify([...target, nearbyTypes, innerRadius, outerRadius, sampleGoal])
}
export const position = (point: Point): Position => [point.lng, point.lat]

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
        const issue = serviceIssue(result)
        if (issue) {
          clear()
          reject(issue)
        } else if (status === 'no_data') {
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

// 只有服务明确返回空结果时才补查或扩圈。缺字段与错误载荷不属于空样本。
function searchHits(result: Results | null): Hit[] {
  if (!result) return []
  const hits = result.poiList?.pois
  if (!Array.isArray(hits)) throw new Error('检索数据不完整')
  return hits
}

async function analyze(
  sdk: SDK,
  point: Point,
  signal: AbortSignal,
  host: Window,
  { cleanPois, classify }: Spatial,
  seed?: SearchOption,
  constraint?: Pick<SearchArea, 'city' | 'district'>,
) {
  const center = position(point)
  let addressFailed = false
  let issue: MapIssue | undefined
  const addressQuery = request<Address>(host, (cb) => {
    new sdk.Geocoder({ extensions: 'all' }).getAddress(center, cb)
  }, signal).catch((error) => {
    addressFailed = true
    if (error instanceof MapIssue) issue = error
    return null
  })
  const nearby = (radius: number) =>
    request<Results>(host, (cb) => {
      // 限定到餐饮、购物、生活服务、商务住宅、科教、公司企业，避免空关键词返回无关交通设施。
      const search = new sdk.PlaceSearch({ pageSize: 25, type: nearbyTypes, city: '全国' })
      search.searchNearBy('', center, radius, cb)
    }, signal).then(searchHits)

  let radius = innerRadius
  const warnings: string[] = []
  let rawPois: Place['rawPois'] = []
  let failed = false
  // 两个请求同时开始，区划回来后再决定是否要扩圈，不为单个 POI 反复查询地址。
  const innerQuery = nearby(innerRadius).catch((error) => {
    failed = true
    if (error instanceof MapIssue) issue = error
    return null
  })
  const [addressResult, hits] = await Promise.all([addressQuery, innerQuery])
  if (signal.aborted) throw new Error('查询已取消')
  const geo = addressResult?.regeocode
  if (failed && !geo) throw issue ?? new Error('地图服务未响应')
  const component = geo?.addressComponent
  const province = label(component?.province)
  const geoCity = label(component?.city) || (/^(上海|北京|重庆|天津)市?$/.test(province) ? province : '')
  const geoDistrict = label(component?.district)
  const city = geoCity || seed?.city || ''
  const district = geoDistrict || seed?.district || ''
  const area = { city, district }
  if ((seed && areaConflict(seed, area)) || (constraint && areaConflict(constraint, area)))
    throw new MapIssue(connectionErrors.conflict)
  let hasConflict = false
  function inArea(hit: Hit) {
    if (!areaConflict(area, hitArea(hit))) return true
    hasConflict = true
    return false
  }
  if (hits) {
    const inner = hits.filter(inArea)
    rawPois = cleanPois(inner, innerRadius, point)
    if (!issue && rawPois.length < sampleGoal) {
      try {
        const outer = await nearby(outerRadius)
        rawPois = cleanPois([...inner, ...outer.filter(inArea)], outerRadius, point)
        radius = outerRadius
        warnings.push('500 米内样本不足 5 个，已扩大至 1 公里')
      } catch (error) {
        failed = true
        if (error instanceof MapIssue) issue = error
      }
    }
  }
  if (failed && !geo && !rawPois.length) throw issue ?? new Error('地图服务未响应')
  if (failed) warnings.push(rawPois.length ? '扩大范围失败，仅展示 500 米内样本' : '周边查询失败，请检查高德配置或重试')
  if (hasConflict) warnings.push('已剔除与选点区划冲突的场所')
  if (issue) warnings.push(issue.message)
  if (!geoDistrict || !geoCity) warnings.push('区划信息不完整，请核对位置')
  if (!failed && !rawPois.length) warnings.push('暂无可核实的周边场所，请换个选点')
  const searchAddress = label(seed?.address)
  const address = label(geo?.formattedAddress) || searchAddress
  const name =
    label(seed?.name) ||
    label(geo?.aois?.[0]?.name) ||
    address ||
    `${point.lng.toFixed(5)}, ${point.lat.toFixed(5)}`
  const poIs = classify(rawPois)
  const place: Place = {
    id: `amap-${point.lng}-${point.lat}`,
    source: 'amap',
    x: 50,
    y: 50,
    ...point,
    name,
    areas: [...new Set((Array.isArray(geo?.aois) ? geo.aois : []).map(a => label(a?.name)).filter(Boolean))].slice(0, 5),
    address,
    searchAddress,
    lookup: seed ? 'keyword' : 'coordinate',
    geocode: addressFailed ? 'failed' : geo ? 'returned' : 'empty',
    district: district || '未分区',
    city: city || '未知城市',
    type: label(seed?.type) || poIs[0]?.label || '地图选点',
    rawPois,
    poIs,
    radius,
    districtVerified: !!geoCity && !!geoDistrict,
    nearbyFailed: failed,
    queriedAt: new Date().toTimeString().slice(0, 5),
    warning: warnings.join('。') || undefined,
  }
  return { place, cacheable: !failed && !addressFailed && !!geoCity && !!geoDistrict && rawPois.length > 0 }
}

// 一次连接只保留少量成功结果。不同视图共用本次会话，断开后不再引用任何结果。
function sessionQueries(
  sdk: SDK,
  host: Window,
  { spatial, queries, initialArea, preferredCity }: MapServices,
  events: MapEvents,
  lifetime: AbortSignal,
) {
  const cache = new Map<string, { expires: number; place: Place }>()
  const now = () => host.performance.now()
  let waiting = false
  lifetime.addEventListener('abort', () => cache.clear(), { once: true })

  function debounce(signal: AbortSignal) {
    waiting = true
    return new Promise<void>((resolve) => {
      function finish() {
        waiting = false
        host.clearTimeout(timer)
        signal.removeEventListener('abort', finish)
        resolve()
      }
      const timer = host.setTimeout(finish, clickDelay)
      signal.addEventListener('abort', finish)
    })
  }

  async function lookup(input: Point | string, signal: AbortSignal, onCenter?: (point: Point) => void) {
    const preferred = preferredCity?.() ?? ''
    const key = queryKey(input) + (typeof input === 'string' ? preferred.trim().replace(/市$/, '') : '')
    const saved = cache.get(key)
    if (saved && saved.expires > now()) return saved.place
    cache.delete(key)
    let seed: SearchOption | undefined
    let expected: SearchArea | undefined
    let confirmed = false
    if (typeof input === 'string') {
      expected = (onCenter && initialArea) || explicitArea(input)
      const search = (keyword: string) => request<Results>(host, (cb) => {
        new sdk.PlaceSearch({ pageSize: 10, city: expected?.city || '全国', citylimit: !!expected?.city }).search(keyword, cb)
      }, signal)
      const result = await search(input)
      if (signal.aborted) return
      let options = searchOptions(searchHits(result), expected, preferred)
      // 完整地名未命中时只补查一次。沿用城市限制，让用户核对短名称对应的地址。
      let shortened = false
      if (onCenter && !options.length && expected?.city && expected.district && expected.name && expected.name !== input) {
        const retry = await search(expected.name)
        if (signal.aborted) return
        options = searchOptions(searchHits(retry), expected, preferred)
        shortened = true
      }
      if ((shortened && options.length) || needsChoice(options, expected, input)) {
        seed = await askForPlace(input, options, !!onCenter, signal, events.onCandidates, shortened)
        if (signal.aborted) return
        if (!seed) {
          if (onCenter) throw new MapIssue(connectionErrors.cancelled)
          return
        }
        confirmed = true
      } else seed = options[0]
    }
    const point = spatial.readPoint(typeof input === 'string' ? seed?.location : input)
    if (!point) {
      if (!onCenter) events.onNotice('没有匹配的高德地点，请加上城市名或换个关键词。')
      return
    }
    // 在弹窗里只确认了实际显示的字段。候选缺失区划时，仍需核对原检索范围。
    // 明确选择另一城市后，不再带上原城市的区名。直接点击坐标不限制城市。
    const scope = expected ?? (seed && preferred && preferred !== '未知城市'
      ? { city: preferred, district: '' } : undefined)
    let constraint = scope
    if (confirmed && seed && scope) {
      const changedCity = areaConflict({ city: scope.city, district: '' }, seed)
      constraint = { city: seed.city || scope.city, district: seed.district || (changedCity ? '' : scope.district) }
    }
    onCenter?.(point)
    const { place, cacheable } = await analyze(sdk, point, signal, host, spatial, seed, constraint)
    if (signal.aborted || lifetime.aborted) return
    // 重新提交有歧义的关键词时必须还能改选，不把上次确认的分店当成唯一答案。
    if (cacheable && !confirmed) {
      if (cache.size >= cacheLimit) cache.delete(cache.keys().next().value!)
      cache.set(key, { place, expires: now() + cacheMs })
    }
    return place
  }

  function query(input: Point | string, accept = events.onPlace, fromClick = false) {
    if (lifetime.aborted) return Promise.resolve()
    const target = typeof input === 'string' ? input.trim() : input
    // 等待期连点重新计时，显式定位立即执行。请求已发出时同一输入只替换接收者。
    if (waiting) queries.cancel()
    return queries.run(
      async (signal) => {
        if (fromClick) await debounce(signal)
        if (!signal.aborted) return lookup(target, signal)
      },
      accept,
      (error) => events.onNotice(error instanceof MapIssue ? error.message + '已保留原选点。' : '高德查询超时或失败，已保留原选点。请重试。'),
      queryKey(target),
    )
  }
  return { query, initial: (target: Point | string, onCenter?: (point: Point) => void) => lookup(target, lifetime, onCenter) }
}

// 首查只执行一次。切换 2D/3D 只替换视图，不重载插件、不重做地点分析。
export function connectAmap(
  config: Pick<ApiConfig, 'amapKey' | 'securityJsCode'>,
  mount: HTMLElement,
  services: MapServices,
  events: MapEvents,
  host: Window = window,
) {
  const { loadAmap, spatial, queries } = services
  const lifetime = new AbortController()
  let map: MapView | undefined
  let live: MapSession | undefined
  let detachClick: (() => void) | undefined
  let detachBase: (() => void) | undefined
  let dispose: (() => void) | undefined

  function releaseView() {
    const old = map
    map = undefined
    detachBase?.()
    detachBase = undefined
    live?.clearOverlays?.()
    live = undefined
    try {
      detachClick?.()
    } catch {
      // 即使旧 SDK 不支持解绑，回调也会校验实例。
    }
    detachClick = undefined
    try {
      old?.destroy()
    } catch {
      // SDK 销毁异常时仍清空底图，不能遮住后续视图。
    }
    mount.replaceChildren()
  }
  function destroy() {
    if (lifetime.signal.aborted) return
    lifetime.abort()
    queries.cancel()
    events.onSession(null)
    events.onBusy(false)
    dispose?.()
    releaseView()
  }

  function fallback(message?: string) {
    if (lifetime.signal.aborted) return
    destroy()
    events.onStatus(message ? 'failed' : 'demo', message)
    if (message) events.onNotice(message)
  }

  async function connect(sdk: SDK) {
    if (lifetime.signal.aborted) return
    const { initial, query } = sessionQueries(sdk, host, services, events, lifetime.signal)
    function create(tilt: boolean, center: Point, zoom: number) {
      map = new sdk.Map(mount, {
        center: position(center),
        zoom,
        viewMode: tilt ? '3D' : '2D',
        pitch: tilt ? 38 : 0,
        rotateEnable: tilt,
        pitchEnable: tilt,
        showBuildingBlock: tilt,
      })
      if (tilt && (!map.setPitch || map.getViewMode?.() === '2D')) throw new Error('设备不支持 3D')
      // 地点检索和地图底图独立返回。未收到 complete 时不把检索成功当成底图可见。
      const emit = events.onBasemap
      if (emit) {
        const view = map
        emit('loading')
        let active = true
        let loaded = false
        const timeout = host.setTimeout(() => {
          if (active && !loaded) emit('delayed')
        }, 9000)
        const done = () => {
          if (!active || loaded) return
          loaded = true
          host.clearTimeout(timeout)
          emit('complete')
        }
        detachBase = () => {
          active = false
          host.clearTimeout(timeout)
          try { view.off?.('complete', done) } catch { /* 旧图的回调已失效 */ }
        }
        try { view.on('complete', done) } catch { emit('delayed') }
      }
      return map
    }

    function activate(view: MapView, tilt: boolean, canTilt = true) {
      const click = (event: { lnglat?: Hit['location'] }) => {
        if (map !== view || lifetime.signal.aborted) return
        const point = spatial.readPoint(event.lnglat)
        if (point) void query(point, events.onPlace, true)
      }
      view.on('click', click)
      detachClick = () => view.off?.('click', click)
      live = { sdk, map: view, query, tilt, canTilt, switchView: () => switchView(view), retryView: () => switchView(view, true) }
      events.onSession(live)
    }

    function switchView(view: MapView, retry = false) {
      if (view !== map || !live || (!retry && !live.canTilt) || lifetime.signal.aborted) return
      const tilt = retry ? live.tilt : !live.tilt
      const canTilt = live.canTilt
      const satellite = live.satellite
      let center: Point | null
      let zoom: number
      try {
        center = spatial.readPoint(view.getCenter?.())
        zoom = view.getZoom()
        if (!center || !Number.isFinite(zoom)) throw new Error('视口不可用')
      } catch {
        events.onNotice('暂时无法读取地图视角，已保留当前视图。')
        return
      }
      queries.cancel()
      try {
        releaseView()
        activate(create(tilt, center, zoom), tilt, canTilt)
      } catch {
        try {
          releaseView()
          activate(create(false, center, zoom), false, false)
          events.onNotice('当前设备无法切换视图，已恢复轻量 2D 地图。')
        } catch {
          fallback(connectionErrors.rebuild)
          return
        }
      }
      if (satellite) {
        try {
          live.map.add(satellite)
          live.satellite = satellite
        } catch {
          events.onNotice('卫星图层未能恢复，已使用普通底图。')
        }
      }
    }

    let stage: 'search' | 'map' | 'area' = 'search'
    function openMap(point: Point) {
      stage = 'map'
      create(false, point, 15)
      stage = 'area'
    }
    try {
      events.onBusy(true)
      // 演示点只有示意坐标，拿到高德返回的真实中心才创建地图。已有真实坐标可直接建图。
      const target = services.initialTarget
      if (typeof target !== 'string') openMap(target)
      const place = await initial(target, typeof target === 'string' ? openMap : undefined)
      if (lifetime.signal.aborted) return
      if (!place || !map) {
        fallback(connectionErrors.empty)
        return
      }
      stage = 'map'
      activate(map, false)
      events.onInitial(place)
      events.onStatus('ready')
      events.onBusy(false)
    } catch (error) {
      fallback(error instanceof MapIssue ? error.message : connectionErrors[stage])
    }
  }

  // 留空、缺项和不支持的协议会同步回退，不能再覆盖为连接中。
  dispose = loadAmap(config, connect, fallback, host)
  if (dispose) events.onStatus('loading')
  return destroy
}
