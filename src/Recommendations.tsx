import { ArrowUpRight, ChevronDown, Compass, LocateFixed, MapPin } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { recommendPlaces } from './recommend'
import type { MicroSpot, Place, Product } from './types'

type Props = {
  ranking: ReturnType<typeof recommendPlaces>
  place: Place
  product?: Product
  spots: MicroSpot[]
  index: number
  selectArea: (district: string) => void
  selectPlace: (p: Place) => void
  selectSpot: (name: string) => void
}

export function Recommendations({ ranking, place, product, spots, index, selectArea, selectPlace, selectSpot }: Props) {
  const { rows, best, districts, scope, tied, mixedRadius } = ranking
  const mapped = place.source === 'amap'
  const nearby = mapped && rows.length === 1
  const current = rows.find(row => row.place.id === place.id)
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (rail.current) rail.current.scrollLeft = 0
  }, [product?.id, scope, place.city, mapped])
  const caption = nearby ? '周边会面点' : !product ? '候选地点' : !best ? '样本待核实'
    : tied ? '试访并列' : best.facts.direct ? '建议先去' : '可先探索'
  const source = mapped ? '已查选点' : '模拟选点'
  const area = place.city + (mapped ? ' · 已查' : ' · 全市')
  return (
    <section className="recommendations" aria-label="地点推荐">
      <div className="row">
        <h3><Compass />{caption}</h3>
        <small>{nearby ? place.radius + ' m · 高德样本' : rows.length + ' 个' + source}
          {mixedRadius && <span> · 仅比 {place.radius} m</span>}</small>
        <div className="area-filter">
          <MapPin />
          <span>{scope || area}</span>
          <ChevronDown />
          <select aria-label="推荐范围" value={scope} onChange={(e) => selectArea(e.target.value)}>
            <option value="">{area}</option>
            {districts.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
      </div>
      <div className={'recommend-list' + (nearby ? ' near-map' : '')} ref={rail}>
        {nearby ? spots.length ? spots.map((spot, i) => (
          <button key={spot.name} onClick={() => selectSpot(spot.name)} aria-pressed={index === i} title={spot.name}>
            <span>{i + 1}</span>
            <div>
              <b>{spot.name}</b>
              <small>{spot.distance == null ? '距离待核实' : (spot.estimated ? '直线约 ' : '') + Math.round(spot.distance) + ' m'}</small>
            </div>
          </button>
        )) : <p>未找到可核实的会面点。请在地图上另选一处或搜索地标。</p>
          : rows.map(({ place: p, card, facts, rank, excluded, tied: equal, disambiguation }, i) => (
            <button key={p.id} onClick={() => selectPlace(p)} aria-pressed={p.id === place.id}
              title={[p.name, disambiguation, facts.reason].filter(Boolean).join(' · ')}>
              <span>{rank ?? <LocateFixed />}</span>
              <div>
                <b>{p.name}</b>
                {disambiguation && <small className="place-address">{disambiguation}</small>}
                <small>{mapped && mixedRadius ? p.radius + ' m' : p.district}
                  {product && <span aria-label={rank ? '试访优先级 ' + card.score + ' 分' : excluded}>
                    {' · ' + (rank ? (equal ? '并列 ' : '') + card.score + ' 分' : excluded)}
                  </span>}</small>
              </div>
              {i === 0 && product && best?.facts.direct && !tied && <i aria-hidden="true" />}
            </button>
          ))}
      </div>
      {current && (
        <button className="quick-analysis" aria-label="展开当前选点的地图分析" aria-controls="place-evidence"
          onClick={() => {
            const analysis = document.querySelector<HTMLDetailsElement>('#place-evidence')
            if (!analysis) return
            analysis.open = true
            analysis.querySelector('summary')?.focus({ preventScroll: true })
            document.querySelector('.scroll .intro')?.scrollIntoView({ block: 'start' })
          }}>
          <span>{best && best !== current && '当前 · '}{current.facts.brief}</span>
          <span>地图分析 <ArrowUpRight /></span>
        </button>
      )}
      {mapped && spots[index] && (
        <p className="active-spot-caption" aria-live="polite">
          {index + 1} · {spots[index].name}
          {spots[index].address && !spots[index].name.includes(spots[index].address) && ' · ' + spots[index].address}
        </p>
      )}
    </section>
  )
}
