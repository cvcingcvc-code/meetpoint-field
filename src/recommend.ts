import { buildStrategy, explainPlace } from './strategy.ts'
import type { Place, Product } from './types'

// 只比较同城、同来源、与当前点同半径的样本。保留其他点以便用户切换和复核。
export function recommendPlaces(current: Place, choices: Place[], product?: Product, district = '') {
  const normalize = (s: string) => s.trim() === '未知城市' ? '' : s.trim().replace(/市$/, '')
  const city = normalize(current.city)
  const unique = new Map<string, Place>()
  for (const choice of [...choices, current]) {
    if (choice.source !== current.source || normalize(choice.city) !== city) continue
    if (!city && choice.id !== current.id) continue
    unique.set(choice.id, choice)
  }
  const districts = [...new Set([...unique.values()].map((p) => p.district))].filter(d => d && d !== '未分区')
  const scope = districts.includes(district) ? district : ''
  const entries = [...unique.values()]
    .filter(p => !scope || p.district === scope)
    .map(place => {
      const facts = explainPlace(place, product)
      const card = buildStrategy(place, product, facts)
      const excluded = !product ? '不带产品' : place.radius !== current.radius ? '半径不同'
        : !facts.supported ? '样本待核实' : !facts.eligible ? '关联不足' : ''
      return { place, card, facts, excluded }
    })
    .sort((a, b) => Number(!!a.excluded) - Number(!!b.excluded)
      || (!a.excluded && !b.excluded ? b.card.score - a.card.score : 0))
  // 推荐和区域对比沿用检索返回的入口地址。原名和足迹标识保持不变。
  function distinguish(p: Place) {
    if (p.source !== 'amap') return ''
    const peers = entries.filter(({ place }) => place.id !== p.id && place.name.trim() === p.name.trim())
    if (!peers.length) return ''
    const location = (item: Place) => item.searchAddress?.trim() || item.address?.trim()
    const address = location(p)
    return address && !peers.some(row => location(row.place) === address)
      ? address : p.lng + ', ' + p.lat
  }
  const rows = entries.map((entry, i) => ({
    ...entry,
    disambiguation: distinguish(entry.place),
    rank: entry.excluded ? undefined : entries.findIndex(r => !r.excluded && r.card.score === entry.card.score) + 1,
    tied: !entry.excluded && entries.some((r, j) => j !== i && !r.excluded && r.card.score === entry.card.score),
  }))
  const best = rows.find(row => row.rank === 1)
  return {
    scope, districts, rows, best, tied: best?.tied ?? false,
    mixedRadius: rows.some(row => row.place.radius !== current.radius),
    compared: rows.filter(row => row.rank).length,
  }
}
