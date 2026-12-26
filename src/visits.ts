import type { Visit, VisitResult } from './types'

export function localDate(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function validCount(value: number) {
  return Number.isSafeInteger(value) && value >= 0
}

export function validateResearchCounts(reach: number, evidenceCount: number): string {
  return [reach, evidenceCount].every(validCount) ? '' : '请填写大于或等于 0 的整数'
}

export function validateCounts(reach: number, trials: number, leads: number): string {
  if (![reach, trials, leads].every(validCount)) return '请填写大于或等于 0 的整数'
  if (trials > reach) return '体验人数不能超过触达人数'
  if (leads > reach) return '有效线索不能超过触达人数'
  return ''
}

// 旧版仅在开场白中标记用途，未记录证据条数。保留原记录，不从备注或线索推算。
export function visitResult(visit: Visit): VisitResult | { purpose: 'research'; evidenceCount: undefined } {
  if (visit.purpose) return visit
  return visit.opening?.startsWith('市场调研 · ')
    ? { purpose: 'research', evidenceCount: undefined }
    : { purpose: 'pitch', trials: visit.trials, leads: visit.leads }
}

export function markerStatus(visit: Visit): 'none' | 'positive' | 'strong' {
  const result = visitResult(visit)
  if (result.purpose === 'research') return result.evidenceCount ? 'positive' : 'none'
  if (!visit.reach || !result.leads) return 'none'
  return result.leads / visit.reach >= 0.3 ? 'strong' : 'positive'
}

function chronological(a: Visit, b: Visit) {
  return (a.date || '').localeCompare(b.date || '') || a.time.localeCompare(b.time)
}

export function filterVisits(
  visits: Visit[],
  date: string,
  productId: string,
  source: Visit['source'],
): Visit[] {
  return visits
    .filter((item) => item.date === date && item.productId === productId && item.source === source)
    .sort(chronological)
}

function totals(visits: Visit[]) {
  let reach = 0,
    trials = 0,
    leads = 0
  const research = { visits: 0, reach: 0, evidenceCount: 0, unreported: 0 }
  for (const item of visits) {
    const result = visitResult(item)
    if (result.purpose === 'research') {
      research.visits++
      research.reach += item.reach
      if (result.evidenceCount == null) research.unreported++
      else research.evidenceCount += result.evidenceCount
      continue
    }
    reach += item.reach
    trials += result.trials
    leads += result.leads
  }
  const rate = reach ? Math.round((leads / reach) * 1000) / 10 : 0
  return { reach, trials, leads, rate, pitchVisits: visits.length - research.visits, research }
}

function suggest(visits: Visit[], counts: ReturnType<typeof totals>) {
  const blocked = visits.find((item) => item.feedback === '场地受限')
  if (blocked) return `先与「${blocked.spotName}」确认场地许可，未获同意就换点。`
  const latest = visits[visits.length - 1]
  const example = visits.find((item) => {
    const result = visitResult(item)
    return result.purpose === 'pitch' && result.leads > 0 && item.feedback !== '明确拒绝'
  })
  if (example) {
    return `只跟进「${example.spotName}」同意联系的人，复访时用相同开场再试一次。`
  }
  if (latest.feedback === '明确拒绝') return '尊重拒绝，不再跟进对方。下次先征询其他人的交流意愿。'
  if (latest.feedback === '当下没空') {
    return `换个时段再到「${latest.spotName}」，先确认对方是否方便聊 30 秒。`
  }
  const research = visitResult(latest).purpose === 'research'
  if (research && counts.research.evidenceCount) {
    return '对照已记录的需求证据，再找一个现有做法已经够用的反例。'
  }
  const reach = research ? counts.research.reach : counts.reach
  if (!reach) return '先确认场地许可，换个时段观察是否有人愿意停留。'
  if (research) return '请对方还原最近一次经历，记下具体做法和结果。'
  switch (latest.feedback) {
    case '场景不符':
      return '另选一个点，先了解对方现在如何解决这个问题，再决定是否演示。'
    case '希望试用':
      return '准备一个免注册的试用样例，演示后询问是否愿意继续体验。'
  }
  if (counts.trials) return '体验后先问「哪一步对你有用？」再征求试用意愿，记下顾虑。'
  return '先问对方最近一次遇到这个问题的场景，愿意聊再演示 30 秒。'
}

export function summarize(visits: Visit[]) {
  const groups = new Map<string, Visit[]>()
  for (const visit of [...visits].sort(chronological)) {
    const name = `${visit.city.trim() || '未知城市'} · ${visit.district.trim() || '未分区'}`
    const group = groups.get(name)
    if (group) group.push(visit)
    else groups.set(name, [visit])
  }
  const regions = Array.from(groups, ([name, items]) => {
    const counts = totals(items)
    const pitch = items.filter((v) => visitResult(v).purpose === 'pitch')
    const research = items.filter((v) => visitResult(v).purpose === 'research')
    const suggestion = [
      pitch.length && '推广体验 · ' + suggest(pitch, counts),
      research.length && '市场调研 · ' + suggest(research, counts),
    ]
      .filter(Boolean)
      .join('\n')
    return { name, visits: items, ...counts, suggestion }
  })
  return { ...totals(visits), regions }
}

// 用户填写的反馈和模型建议只能作为文本进入 Markdown。
export function plain(value: string) {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[\\`*_{}[\]()<>#|~!]/g, '\\$&')
}

export function visitMetrics(visit: Visit) {
  const result = visitResult(visit)
  if (result.purpose === 'research') {
    const evidence = result.evidenceCount == null ? '未记录' : result.evidenceCount + ' 条'
    return `市场调研 · 触达 ${visit.reach} 人 · 需求证据 ${evidence}`
  }
  return `推广体验 · 触达 ${visit.reach} 人 · 体验 ${result.trials} 人 · 有效线索 ${result.leads} 条`
}

export function researchMetrics(research: ReturnType<typeof totals>['research']) {
  const { visits, reach, evidenceCount, unreported } = research
  const evidence = unreported === visits ? '未记录' : evidenceCount + ' 条'
  const missing = unreported && unreported < visits ? `（另有 ${unreported} 次未记录）` : ''
  return `市场调研 ${visits} 次 · 触达 ${reach} 人 · 需求证据 ${evidence}${missing}`
}

export function summaryLines(counts: ReturnType<typeof totals>) {
  const { pitchVisits, reach, trials, leads, rate, research } = counts
  const lines: string[] = []
  if (pitchVisits) {
    const leadRate = reach ? rate + '%' : '—'
    lines.push(`推广体验 ${pitchVisits} 次 · 触达 ${reach} 人 · 体验 ${trials} 人 · 有效线索 ${leads} 条 · 线索率 ${leadRate}`)
  }
  if (research.visits) lines.push(researchMetrics(research))
  return lines
}

// 调用方先使用 filterVisits 选取同日、同产品、同来源的数据。
export function buildReport(visits: Visit[]): string {
  if (!visits.length) return '暂无走访记录。'
  const first = visits[0]
  const { regions, ...counts } = summarize(visits)
  const source = first.source === 'demo' ? '演示数据，仅供演练' : '高德选点，结果由走访者填写'
  const formula = counts.pitchVisits ? '推广线索率按有效线索数除以推广触达人数计算。' : ''
  const lines = [
    `# ${plain(first.productName)} 走访日报 · ${plain(first.date)}`,
    '',
    `> ${source}。${formula}各次记录累加，未跨场次去重。`,
    '',
    `走访 ${regions.length} 个区域，共 ${visits.length} 次`,
    '',
    summaryLines(counts).join('\n\n'),
    '',
    '以下结果只描述本次走访，客群和话术效果仍需复测。',
  ]
  for (const region of regions) {
    lines.push('', `## ${plain(region.name)}`, '', summaryLines(region).join('\n\n'), '')
    for (const item of region.visits) {
      const point =
        item.areaName && item.areaName !== item.spotName
          ? `${item.areaName} / ${item.spotName}`
          : item.spotName
      lines.push(`- ${plain(item.time)} **${plain(point)}** · ${visitMetrics(item)}`)
      const feedback = [item.feedback, item.note].map(plain).filter(Boolean).join(' · ')
      if (feedback) lines.push(`  - 反馈　${feedback}`)
      if (item.opening.trim()) lines.push(`  - 参考开场　${plain(item.opening)}`)
      if (item.next.trim()) lines.push(`  - 下一步　${plain(item.next)}`)
    }
    lines.push('', `**明日建议**　${plain(region.suggestion)}`)
  }
  return lines.join('\n')
}
