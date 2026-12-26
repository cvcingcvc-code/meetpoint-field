import { useEffect, useState, type RefObject } from 'react'
import {
  ArrowUpRight,
  Building2,
  Ellipsis,
  GraduationCap,
  House,
  Layers,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react'
import type { BaseStatus } from './amapSession'
import { Modal } from './Dialogs'
import { featuredPlace, mapSearchText, places, searchDemo } from './data'
import { demoTrail, groupTrail } from './demoTrail'
import { explainPlace } from './strategy'
import { recommendPlaces } from './recommend'
import { markerStatus } from './visits'
import type { Place, Product, Visit } from './types'

// A drawn neighbourhood diagram, deliberately independent of geographic tile providers.
const streets = [
  'M-50 260 L260 202 Q290 195 320 210 L525 316 L1060 216',
  'M-50 545 L315 485 Q375 476 403 447 L578 273 Q601 250 631 243 L1040 156',
  'M169 -24 L253 370 Q261 405 280 429 L528 770',
  'M576 -45 L663 368 Q669 390 700 421 L1000 689',
  'M-18 415 L259 363 L582 413 Q626 420 725 379 L1050 306',
  'M832 -20 L872 179 L912 324 Q920 353 915 389 L877 780',
  'M-40 675 L553 532 Q594 522 633 544 L1040 787',
  'M40 -30 L62 105 L116 351 L145 483 L123 765',
  'M421 -23 L469 217 Q473 237 460 253 L312 456 L222 790',
  'M-30 147 L766 -32',
  'M631 739 L641 479 L497 313',
]
function Streets() {
  return (
    <svg className="streets" viewBox="0 0 1000 730" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <pattern
          id="blocks"
          width="182"
          height="140"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-12)"
        >
          <rect width="182" height="140" fill="#f2f2eb" />
          <path
            stroke="white"
            strokeWidth="5"
            fill="none"
            d="M0 0H182V140H0Z M78 0V79H0 M126 79V140 M78 62H182"
          />
          <g fill="#e4e6df">
            <rect x="8" y="8" width="21" height="60" rx="3" />
            <rect x="37" y="8" width="31" height="22" rx="3" />
            <rect x="37" y="38" width="31" height="30" rx="3" />
            <rect x="86" y="9" width="80" height="16" rx="3" />
            <rect x="86" y="31" width="48" height="21" rx="3" />
            <rect x="140" y="31" width="29" height="21" rx="3" />
            <rect x="10" y="86" width="40" height="40" rx="3" />
            <rect x="58" y="86" width="60" height="16" rx="3" />
            <rect x="58" y="109" width="60" height="16" rx="3" />
            <rect x="138" y="74" width="32" height="52" rx="3" />
          </g>
        </pattern>
        <pattern id="trees" width="24" height="19" patternUnits="userSpaceOnUse">
          <rect width="24" height="19" fill="#d4e7cc" />
          <circle cx="6" cy="5" r="3" fill="#bfdcba" />
          <circle cx="18" cy="14" r="3" fill="#c8dfbd" />
        </pattern>
      </defs>
      <rect width="1000" height="730" fill="url(#blocks)" />
      <g fill="url(#trees)">
        <path d="M-10 110 Q65 170 105 251 L140 403 L-10 425Z" />
        <path d="M426 0 L575 0 L607 150 Q538 174 471 128Z" />
        <path d="M730 135 L845 107 L872 189 L751 219Z" />
        <path d="M644 519 Q745 461 869 548 L878 712 L649 633Z" />
        <path d="M219 601 L389 557 L427 643 L245 723Z" />
        <path d="M523 402 L590 341 L647 403 L555 432Z" />
      </g>
      <path
        d="M0 735 C115 454 412 654 514 484 S552 348 785 330 S868 153 1065 62"
        stroke="#c2dfd2"
        strokeWidth="95"
        fill="none"
      />
      <path
        d="M0 735 C115 454 412 654 514 484 S552 348 785 330 S868 153 1065 62"
        stroke="#aacfdf"
        strokeWidth="61"
        fill="none"
      />
      <path d="M578 412 Q470 365 345 354 T0 170" stroke="#b8d9e5" strokeWidth="15" fill="none" />
      {['#dedfd5', '#fffefa'].map((color, layer) => (
        <g key={color} stroke={color} fill="none">
          {streets.map((d, i) => (
            <path d={d} key={i} strokeWidth={(i < 4 ? 17 : 10) - layer * 3} />
          ))}
        </g>
      ))}
      {streets.slice(0, 4).map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#f3dca9" strokeWidth="6" />
      ))}
      <path
        d="M-24 301 L255 243 Q281 237 306 250 L497 356 Q515 366 542 361 L890 287 L1042 259"
        stroke="#c6bbd4"
        strokeWidth="4"
        fill="none"
        strokeDasharray="7 4"
      />
      {[
        [155, 264],
        [403, 303],
        [610, 347],
        [833, 299],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="6" fill="white" stroke="#afa3bf" strokeWidth="4" />
      ))}
    </svg>
  )
}

type Props = {
  mount: RefObject<HTMLDivElement>
  status: string
  basemap: BaseStatus
  retryView: () => void
  busy: boolean
  cancelQuery: () => void
  place: Place
  product?: Product
  recommendedId?: string
  trail: Visit[] | null
  trailDate?: string
  choose: (p: Place) => void
  search: (q: string) => void
  zoom: (n: number) => void
  layer: () => void
  canTilt: boolean
  tilt: boolean
  switchTilt: () => void
  openApi: (query?: string) => void
  compare: () => void
}
export function CityMap({
  mount,
  status,
  basemap,
  retryView,
  busy,
  cancelQuery,
  place,
  product,
  recommendedId,
  trail,
  trailDate,
  choose,
  search,
  zoom,
  layer,
  openApi,
  compare,
  canTilt,
  tilt,
  switchTilt,
}: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [otherCities, showCities] = useState(false)
  const [three, setThree] = useState(true)
  const [City3D, render3D] = useState<typeof import('./City3D').City3D>()
  const [fallback, setFallback] = useState(false)
  const real = status === 'ready'
  const demo = !real && status !== 'loading'
  useEffect(() => {
    if (!demo || !three || fallback || City3D) return
    let cancelled = false
    // 先画可操作的 2D 地图。没有 WebGL 2 或脚本加载失败时继续使用它。
    const frame = requestAnimationFrame(async () => {
      try {
        const context = document.createElement('canvas').getContext('webgl2')
        if (!context) return setFallback(true)
        context.getExtension('WEBGL_lose_context')?.loseContext()
        const module = await import('./City3D')
        if (!cancelled) render3D(() => module.City3D)
      } catch {
        if (!cancelled) setFallback(true)
      }
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [demo, three, fallback, City3D])
  useEffect(() => {
    setQuery('')
    setOpen(false)
  }, [real])
  const results = real ? [] : searchDemo(query)
  const city = place.source === 'demo' ? place.city : featuredPlace.city
  const visibleCities = ['上海', '杭州', '北京']
  if (!visibleCities.includes(city)) visibleCities[2] = city
  const markers = places.filter((p) => p.city === city)
  const visible = demoTrail(trail, city)
  const groups = groupTrail(visible)
  let caption = fallback
    ? '模拟数据 · 2D 示意图'
    : three
      ? City3D ? '模拟数据 · 点建筑选点' : '模拟数据 · 正在准备 3D'
      : '演示示意图 · 点位与距离为模拟数据'
  if (status === 'failed') caption = '高德未连接 · 演示地图'
  if (real) caption = basemap === 'complete' ? '高德地图 · 点击查周边' : '高德选点 · 底图加载中'
  if (trailDate) {
    caption = trail
      ? trailDate + (real ? ' · 当日打卡，非行驶轨迹' : ' · 当日本市演示足迹')
      : '记录来源不同，地图未显示足迹'
  }
  const select = (p: Place) => {
    setQuery('')
    setOpen(false)
    showCities(false)
    choose(p)
  }
  function enterCity(name: string) {
    if (name === featuredPlace.city) return select(featuredPlace)
    const local = places.filter(p => p.city === name)
    if (!local.length) return
    const { best } = recommendPlaces(local[0], local, product)
    select(best?.facts.direct ? best.place : local[0])
  }
  return (
    <section aria-label="走访地图" className="map">
      <div className="sdk" ref={mount} />
      {demo && three && !fallback && City3D && (
        <City3D
          markers={markers}
          place={place}
          product={product}
          recommendedId={recommendedId}
          trail={trail}
          choose={select}
          onFallback={() => setFallback(true)}
        />
      )}
      {demo && (!three || fallback || !City3D) && (
        <div className="diagram">
          <Streets />
          {markers.map((p, i) => {
            const active = p.id === place.id
            const priority = product && explainPlace(p, product)
            const Icon = /科技|写字|创业/.test(p.type)
              ? Building2
              : /高校/.test(p.type)
                ? GraduationCap
                : /社区/.test(p.type)
                  ? House
                  : ShoppingBag
            return (
              <div
                key={p.id}
                className={'marker ' + (active ? 'selected' : '')}
                data-upper={p.y < 33 || undefined}
                style={{ left: p.x + '%', top: p.y + '%' }}
              >
                {active && (
                  <div className="range" key={product?.id}>
                    <i />
                    <span>500 m</span>
                  </div>
                )}
                <button className="pin" onClick={() => select(p)} aria-pressed={active} data-recommended={p.id === recommendedId || undefined}>
                  <span className="bubble">
                    <Icon size={18} />
                  </span>
                  <span className="pin-name">
                    {p.name}
                    {priority?.eligible && <b aria-label={'试访优先级 ' + priority.score + ' 分'}>{priority.score}</b>}
                  </span>
                </button>
                {markers.findIndex(marker => marker.district === p.district) === i &&
                  <span className={'zone zone-' + i}>{p.district}</span>}
              </div>
            )
          })}
          {visible.length > 1 && (
            <svg className="trail" viewBox="0 0 100 100" preserveAspectRatio="none">
              <polyline
                points={visible.map(({ visit }) => visit.x + ',' + visit.y).join(' ')}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          )}
          {groups.map(({ entries, label, title }) => {
            const first = entries[0].visit
            const positive = entries.some(({ visit }) => markerStatus(visit) !== 'none')
            return (
              <span key={first.placeId} title={title} aria-label={first.areaName + ' · ' + title}
                className={'number' + (positive ? ' positive' : '')}
                data-right={first.x > 60 || undefined}
                style={{ top: first.y + '%', left: first.x + '%' }}>
                {label}
              </span>
            )
          })}
        </div>
      )}
      {status !== 'loading' && (
        <div className="map-tools">
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault()
              if (!query.trim()) return
              if (real) {
                setOpen(false)
                search(mapSearchText(query))
              } else if (results[0] && query.trim().replace(/市$/, '') === results[0].city) enterCity(results[0].city)
              else if (results[0]) select(results[0])
              else {
                setOpen(false)
                openApi(query.trim())
              }
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
            }}
          >
            <button aria-label="搜索">
              <Search />
            </button>
            <input
              type="search"
              aria-label="搜索地点"
              placeholder={real ? '城市、区名或地点' : '搜索地点，如模速空间'}
              maxLength={80}
              value={query}
              onFocus={() => setOpen(true)}
              onChange={(e) => {
                if (real) cancelQuery()
                setQuery(e.target.value)
                setOpen(true)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false)
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="清除搜索"
                onClick={() => {
                  if (real) cancelQuery()
                  setQuery('')
                  setOpen(false)
                }}
              >
                <X />
              </button>
            )}
            {open && !real && (
              <div className="results">
                {results.map((p) => (
                  <button type="button" key={p.id} onClick={() => select(p)}>
                    <MapPin />
                    {p.name}
                    <small>{p.city}</small>
                  </button>
                ))}
                {!results.length && (
                  <button type="button" onClick={() => { setOpen(false); openApi(query.trim()) }}>
                    连接高德，搜索更多地点 <ArrowUpRight />
                  </button>
                )}
              </div>
            )}
          </form>
          {!real && (
            <div className="cities" role="group" aria-label="切换演示城市">
              {visibleCities.map((c) => (
                <button
                  key={c}
                  aria-label={c}
                  aria-pressed={c === city}
                  title={c === featuredPlace.city ? '上海 · 模速空间' : c}
                  className={c === city ? 'chosen' : ''}
                  onClick={() => enterCity(c)}
                >
                  {c}
                  {c === featuredPlace.city && c !== city && <span>· 模速空间</span>}
                </button>
              ))}
              <button aria-label="更多城市" title="更多城市" onClick={() => showCities(true)}><Ellipsis /></button>
            </div>
          )}
          {real && canTilt && (
            <button className="dimension" onClick={switchTilt} aria-label={tilt ? '切换到 2D' : '切换到 3D'}>
              {tilt ? '2D' : '3D'}
            </button>
          )}
          {!real && !fallback && (
            <button
              className="dimension"
              aria-label={three ? '切换到 2D' : '切换到 3D'}
              onClick={() => setThree(!three)}
            >
              {three ? '2D' : '3D'}
            </button>
          )}
        </div>
      )}
      {real && (
        <div className="zoom">
          <button onClick={() => zoom(1)} title="放大">
            <Plus />
          </button>
          <button onClick={() => zoom(-1)} title="缩小">
            <Minus />
          </button>
          <button onClick={layer} title="切换图层">
            <Layers />
          </button>
        </div>
      )}
      {(busy || status === 'loading') && (
        <div className="pending" role="status">
          {busy ? '查询高德周边场所…' : '正在连接高德地图…'}
        </div>
      )}
      {real && basemap === 'delayed' && (
        <div className="base-notice" role="status">
          <span>底图尚未就绪，仍可查看高德地点。</span>
          <button onClick={retryView} disabled={busy}>重载底图</button>
        </div>
      )}
      <div className="map-caption">
        <span className={real ? 'live-source' : 'demo-source'} title={fallback && demo ? '当前设备无法开启 3D，已自动使用 2D' : undefined}>
          {status === 'loading' ? '连接中 · 请稍候' : caption}
        </span>
        <button onClick={compare} disabled={status === 'loading'}>
          区域对比 <ArrowUpRight />
        </button>
      </div>
      {otherCities && demo && (
        <Modal title="切换城市" subtitle="选择演示城市，或连接高德检索全国地点。演示地图中的位置、距离与周边场所仅供练习。" close={() => showCities(false)}>
          <div className="city-list">
            {['上海', '杭州', '北京', '深圳', '广州'].map(name => {
              const options = places.filter(p => p.city === name)
              return (
                <button key={name} aria-pressed={name === city} onClick={() => enterCity(name)}>
                  <b>{name}</b><small>{options.map(p => p.name).join('、')}</small><ArrowUpRight />
                </button>
              )
            })}
          </div>
          <button className="secondary full" onClick={() => { showCities(false); openApi() }}>
            <Search /> 通过高德查找其他城市
          </button>
        </Modal>
      )}
    </section>
  )
}
