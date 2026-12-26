import type { Visit } from './types'

// 与 3D 标签一致，序号来自全天足迹，切换城市只改变可见范围。
export function demoTrail(trail: Visit[] | null, city: string) {
  return trail?.flatMap((visit, index) =>
    visit.source === 'demo' && visit.city === city ? [{ visit, order: index + 1 }] : [],
  ) ?? []
}
