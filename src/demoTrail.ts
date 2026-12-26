import type { Visit } from './types'

// 与 3D 标签一致，序号来自全天足迹，切换城市只改变可见范围。
export function demoTrail(trail: Visit[] | null, city: string) {
  return trail?.flatMap((visit, index) =>
    visit.source === 'demo' && visit.city === city ? [{ visit, order: index + 1 }] : [],
  ) ?? []
}

// 同站多次打卡共用一个标签，明细和连线仍用原始顺序。
export function groupTrail(visible: ReturnType<typeof demoTrail>) {
  const groups = new Map<string, typeof visible>()
  for (const item of visible) {
    const id = item.visit.placeId
    const group = groups.get(id)
    if (group) group.push(item)
    else groups.set(id, [item])
  }
  return [...groups.values()].map(entries => {
    const orders = entries.map(item => item.order)
    const text = orders.join(' · ')
    return { entries, label: entries.length > 3 || text.length > 9 ? entries.length + '次' : text,
      title: '当日足迹 ' + orders.join('、') }
  })
}
