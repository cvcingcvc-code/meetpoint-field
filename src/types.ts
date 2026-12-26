export type Product = {
  id: string
  name: string
  tagline: string
  pain: string
  audience: string
  hook: string
  color: string
}

export type ApiConfig = {
  amapKey: string
  securityJsCode: string
  baseURL: string
  apiKey: string
  model: string
}

export type Poi = { label: string; count: number; color: string }
export type Point = { lng: number; lat: number }
export type RawPoi = Partial<Point> & { name: string; type: string; address?: string; distance?: number; estimated?: boolean }
export type MicroSpot = Omit<RawPoi, 'type'> & { reason: string; action: string }
export type Place = Point & {
  id: string
  name: string
  district: string
  city: string
  type: string
  x: number
  y: number
  poIs: Poi[]
  rawPois: RawPoi[]
  source: 'demo' | 'amap'
  radius: number
  warning?: string
  address?: string
  searchAddress?: string
  lookup?: 'keyword' | 'coordinate'
  geocode?: 'returned' | 'empty' | 'failed'
  areas?: string[]
  queriedAt?: string
  districtVerified?: boolean
  nearbyFailed?: boolean
}

export type Strategy = {
  score: number
  tier: string
  people: string
  peak: string
  micro: MicroSpot[]
  question: string
  opening: string
  followUp?: string
  risk: string
  evidence: string
  demo: string
  next: string
}

export type Hypothesis = {
  text: string
  origin: '档案推测' | '今日目标' | '我的判断' | '走访计划'
}

// 只有用户明确确认的下一问可以进入计划。这里没有联系人、原话或触达任务。
export type NextCheck = {
  person: string
  question: string
  hypothesis: string
  approach: 'entry' | 'general'
}

export type MeetingGoal = '了解行业' | '验证产品' | '探讨合作'
export type WorkKind = 'inventory' | 'onboarding' | 'followup' | 'creation'
export type MeetingGuide = {
  goal: MeetingGoal
  opening: string
  followUp: string
  recap: string
  example?: string
  check?: NextCheck
}

// 一条见闻无需推算触达、线索或需求证据，体验也只由走访者手动确认。
export type VisitResult =
  | { purpose: 'pitch'; reach: number; trials: number; leads: number }
  | { purpose: 'research'; reach: number; evidenceCount: number }
  | { purpose: 'conversation'; goal: MeetingGoal; question?: string; tried?: boolean }

type LegacyResult = { purpose?: undefined; reach: number; trials: number; leads: number }

export type Visit = Point & (VisitResult | LegacyResult) & {
  id: string
  date: string
  time: string
  productId: string
  productName: string
  source: Place['source']
  placeId: string
  areaName: string
  spotName: string
  spotKind?: 'center' | 'candidate'
  city: string
  district: string
  x: number
  y: number
  hypothesis?: Hypothesis
  // 仅保留当时对应的任务类别，不复制产品档案或练习内容。旧足迹可以没有此字段。
  workKind?: WorkKind
  feedback: string
  note: string
  opening: string
  next: string
}
