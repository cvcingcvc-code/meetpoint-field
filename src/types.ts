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
export type RawPoi = Partial<Point> & { name: string; type: string; address?: string; distance?: number }
export type MicroSpot = Partial<Point> & { name: string; distance?: number; reason: string; action: string }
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
  queriedAt?: string
}

export type Strategy = {
  score: number
  tier: string
  people: string
  peak: string
  micro: MicroSpot[]
  opening: string
  risk: string
  evidence: string
  demo: string
  next: string
}

export type VisitResult =
  | { purpose: 'pitch'; trials: number; leads: number }
  | { purpose: 'research'; evidenceCount: number }

type LegacyResult = { purpose?: undefined; trials: number; leads: number }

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
  reach: number
  feedback: string
  note: string
  opening: string
  next: string
}
