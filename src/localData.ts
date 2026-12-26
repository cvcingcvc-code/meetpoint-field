import type { Product, Visit } from './types'
import { validHypothesis } from './validation.ts'
import { readPlan } from './planning.ts'

type Profile = { active: string; custom: Product[] }
export type Archives = {
  'field.products': Profile
  'field.visits': Visit[]
  'field.notes': Record<string, string>
  'field.plans': Record<string, unknown>
  'field.demo': string
}
type Snapshot<T> = { value: T; raw: string | null; protected: boolean }

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function product(row: unknown): row is Product {
  return object(row) && !!row.id &&
    ['id','name','tagline','pain','audience','hook','color'].every(k => typeof row[k] === 'string')
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function visit(row: unknown): row is Visit {
  if (!object(row) || !row.id || !['id','time','productId','productName','placeId','areaName','spotName',
    'city','district','feedback','note','opening','next'].every(k => typeof row[k] === 'string')) return false
  // 早期没有日期的记录也要原样留在档案里，不替它们推测日期。
  if (row.date !== undefined && typeof row.date !== 'string') return false
  if (row.source !== 'demo' && row.source !== 'amap') return false
  if (![row.lng, row.lat, row.x, row.y].every(Number.isFinite)) return false
  if (typeof row.lat !== 'number' || Math.abs(row.lat) > 90 ||
    typeof row.lng !== 'number' || Math.abs(row.lng) > 180) return false
  if (row.hypothesis !== undefined && !validHypothesis(row.hypothesis)) return false
  if (row.workKind !== undefined && (typeof row.workKind !== 'string' ||
      !['inventory', 'onboarding', 'followup', 'creation'].includes(row.workKind))) return false
  if (row.purpose === 'conversation')
    return (row.goal === '了解行业' || row.goal === '验证产品' || row.goal === '探讨合作')
      && (row.question === undefined || typeof row.question === 'string')
      && (row.tried === undefined || typeof row.tried === 'boolean')
  if (typeof row.productId !== 'string' || !row.productId.trim() || !count(row.reach)) return false
  // 调研由一人提供多条证据很正常。只有推广的体验或线索不能大于触达。
  if (row.purpose === 'research') return count(row.evidenceCount)
  return (row.purpose === 'pitch' || row.purpose === undefined) && count(row.trials) && count(row.leads)
    && row.trials <= row.reach && row.leads <= row.reach
}

function validPlan(value: unknown) {
  if (!object(value) || !Array.isArray(value.stops)) return false
  const source = value.stops[0]?.source ?? 'demo'
  if (source !== 'demo' && source !== 'amap') return false
  const plan = readPlan(value, source)
  return (value.goal === undefined || !!plan.goal) && (value.check === undefined || !!plan.check) && plan.stops.length === value.stops.length
}

function distinct<T extends { id: string }>(items: T[]) {
  const seen = new Set<string>()
  return items.filter((row) => {
    if (seen.has(row.id)) return false
    seen.add(row.id)
    return true
  })
}

// 可恢复的部分只作为视图，损坏的原始字符串不被过滤后的短数组覆盖。
function decode(key: keyof Archives, data: unknown): { value: Archives[keyof Archives]; protected: boolean } | undefined {
  if (key === 'field.demo' && typeof data === 'string') return { value: data, protected: false }
  if (key === 'field.visits' && Array.isArray(data)) {
    const value = distinct(data.filter(visit))
    return { value, protected: value.length !== data.length }
  }
  if (!object(data)) return
  if (key === 'field.products' && Array.isArray(data.custom)) {
    const custom = distinct(data.custom.filter(product))
    const active = typeof data.active === 'string' ? data.active : ''
    return { value: { ...data, active, custom }, protected: custom.length !== data.custom.length || data.active !== active }
  }
  if (key === 'field.notes') {
    const value = Object.fromEntries(Object.entries(data).filter((e): e is [string, string] => typeof e[1] === 'string'))
    return { value, protected: Object.keys(value).length !== Object.keys(data).length }
  }
  if (key === 'field.plans') return { value: data, protected: !Object.values(data).every(validPlan) }
}

export function readArchive<K extends keyof Archives>(
  key: K, initial: Archives[K], read: () => string | null
): Snapshot<Archives[K]> {
  try {
    const raw = read()
    if (raw === null) return { value: initial, raw, protected: false }
    const decoded = decode(key, JSON.parse(raw))
    if (decoded) return { value: decoded.value as Archives[K], raw, protected: decoded.protected }
  } catch {
    // 浏览器禁止访问或 JSON 损坏时继续在内存里运行。
  }
  return { value: initial, raw: null, protected: true }
}

// 只备份本页可读的五类业务数据。连接配置、缓存和预演状态没有进入这条路径。
export function downloadArchive(records: Archives) {
  const a = document.createElement('a')
  const blob = new Blob([JSON.stringify(records, null, 2)], { type: 'application/json;charset=utf-8' })
  a.href = URL.createObjectURL(blob)
  a.download = 'MeetPoint-本页记录-' + Date.now() + '.json'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
