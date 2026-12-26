import { buildStrategy, explainPlace } from './strategy.ts'
import type { Place, Product } from './types'

// 限定在本市、同来源已知选点中比较，切产品或区域时不重新调用地图服务。
export function recommendPlaces(current: Place, choices: Place[], product?: Product, district = '') {
  const city = current.city.replace(/市$/, '')
  const unique = new Map<string, Place>()
  for (const choice of [...choices, current]) {
    if (choice.source !== current.source || choice.city.replace(/市$/, '') !== city) continue
    if ((!city || current.city === '未知城市') && choice.id !== current.id) continue
    unique.set(choice.id, choice)
  }
  const districts = [...new Set([...unique.values()].map((p) => p.district))].filter(d => d && d !== '未分区')
  const scope = districts.includes(district) ? district : ''
  const rows = [...unique.values()]
    .filter(p => !scope || p.district === scope)
    .map(place => {
      const card = buildStrategy(place, product)
      const facts = explainPlace(place, product)
      return { place, card, facts }
    })
    .sort((a, b) => Number(b.facts.supported) - Number(a.facts.supported)
      || (product ? b.card.score - a.card.score : b.card.micro.length - a.card.micro.length))
  const first = rows[0]
  const best = first?.facts.supported ? first : undefined
  return {
    scope, districts, rows, best,
    tied: !!best && !!product && rows[1]?.card.score === best.card.score && rows[1].facts.supported,
    mixedRadius: new Set(rows.map(row => row.place.radius)).size > 1,
  }
}
