import { ChevronDown, Compass, LocateFixed, MapPin } from 'lucide-react'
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
  const rail = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (rail.current) rail.current.scrollLeft = 0
  }, [product?.id, scope, place.city, mapped])
  const caption = nearby ? '周边会面点' : !best ? '样本待核实'
    : !product ? '候选地点' : best.facts.direct ? (tied ? '并列推荐' : '建议先去') : '可先探索'
  const source = mapped ? nearby ? '高德样本' : '本市已查' : '模拟选点'
  return (
    <section className="recommendations" aria-label="地点推荐">
      <div className="row">
        <h3><Compass />{caption}</h3>
        <small>{nearby ? place.radius + ' m' : rows.length + ' 个'}{source}{mixedRadius ? ' · 半径不同' : ''}</small>
        <div className="area-filter">
          <MapPin />
          <span>{scope || place.city + ' · 全市'}</span>
          <ChevronDown />
          <select aria-label="推荐范围" value={scope} onChange={(e) => selectArea(e.target.value)}>
            <option value="">{place.city} · 全市</option>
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
          : rows.map(({ place: p, card, facts }, i) => (
            <button key={p.id} onClick={() => selectPlace(p)} aria-pressed={p.id === place.id}
              title={p.name + ' · ' + facts.reason}>
              <span>{!product || !facts.supported ? <LocateFixed /> : rows.findIndex(row => row.card.score === card.score) + 1}</span>
              <div>
                <b>{p.name}</b>
                <small>{p.district}{product && facts.supported ? ' · ' + card.score + ' 分' : ''}</small>
              </div>
              {i === 0 && product && !!best && !tied && <i aria-hidden="true" />}
            </button>
          ))}
      </div>
      {nearby && spots[index] && (
        <p className="active-spot-caption" aria-live="polite">
          {index + 1} · {spots[index].name}
          {spots[index].address && !spots[index].name.includes(spots[index].address) && ' · ' + spots[index].address}
        </p>
      )}
    </section>
  )
}
