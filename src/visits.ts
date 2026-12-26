import { evidenceCount, validationFor } from './validation.ts'
import type { Product, Visit, VisitResult } from './types'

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
export function visitResult(visit: Visit): VisitResult | { purpose: 'research'; reach: number; evidenceCount: undefined } {
  if (visit.purpose) return visit
  return visit.opening?.startsWith('市场调研 · ')
    ? { purpose: 'research', reach: visit.reach, evidenceCount: undefined }
    : { purpose: 'pitch', reach: visit.reach, trials: visit.trials, leads: visit.leads }
}

export function visitLabel(visit: Visit) {
  const result = visitResult(visit)
  if (result.purpose === 'conversation') return result.goal + (result.tried ? ' · 已自愿体验' : '')
  return result.purpose === 'research' ? '调研' : '推广'
}

export function markerStatus(visit: Visit): 'none' | 'positive' | 'strong' {
  const result = visitResult(visit)
  if (result.purpose === 'conversation') return 'none'
  if (result.purpose === 'research') return result.evidenceCount ? 'positive' : 'none'
  if (!result.reach || !result.leads) return 'none'
  return result.leads / result.reach >= 0.3 ? 'strong' : 'positive'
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

// 仅提示同日可切换的档案与条数。另一组原话、地点和人数不进入当前复盘。
export function otherVisits(visits: Visit[], date: string, productId: string, source: Visit['source'], products: Product[]) {
  const catalog = new Map(products.map(product => [product.id, product]))
  const groups = new Map<string, { product?: Product; source: Visit['source']; count: number }>()
  for (const visit of visits) {
    if (visit.date !== date || (visit.productId === productId && visit.source === source)) continue
    const product = catalog.get(visit.productId)
    if (visit.productId && !product) continue
    const key = visit.source + '/' + visit.productId
    const group = groups.get(key)
    if (group) group.count++
    else groups.set(key, { product, source: visit.source, count: 1 })
  }
  return [...groups.values()].sort((a, b) => Number(b.source === source) - Number(a.source === source))
}

export function totals(visits: Visit[]) {
  let reach = 0,
    trials = 0,
    leads = 0,
    conversations = 0
  const research = { visits: 0, reach: 0, evidenceCount: 0, unreported: 0 }
  for (const item of visits) {
    const result = visitResult(item)
    if (result.purpose === 'conversation') {
      conversations++
      continue
    }
    if (result.purpose === 'research') {
      research.visits++
      research.reach += result.reach
      if (result.evidenceCount == null) research.unreported++
      else research.evidenceCount += result.evidenceCount
      continue
    }
    reach += result.reach
    trials += result.trials
    leads += result.leads
  }
  const rate = reach ? Math.round((leads / reach) * 1000) / 10 : 0
  return { reach, trials, leads, rate, pitchVisits: visits.length - research.visits - conversations, research, conversations }
}

// 见闻只用主动选择的标签和原有统计字段归类。自由文本保留在原记录，不能据此推测客户身份或意愿。
export function reviewForVisit(visit: Visit) {
  const { feedback } = visit
  const insight = (finding: string, action: string) => ({ finding, action })
  switch (feedback) {
    case '明确拒绝':
      return insight('对方已经表达了边界，这次交流到此结束。', '不再跟进对方。下次先征询其他人的交流意愿。')
    case '当下没空':
      return insight('时间不合适，尚不能判断需求。', '换个时段，先征询交流意愿。没约好就不再联系。')
    case '场地受限':
      return insight('场地条件限制了这次走访，产品是否适合仍待核实。', '先确认场地许可，未获准就另约地点。')
    case '场景不符':
      return insight('当前场景与预期不符，先核对谁实际负责这件事。', '另选一个点，约实际经手的人还原一次操作。')
    case '支持假设':
      return insight('这次经历支持原假设，不能外推。', '再找一位做法不同的经办人，看看有哪些例外。')
    case '反例':
      return insight('这条反例提醒我们，原来的猜想可能只在特定条件下成立。',
        '写下反例成立的条件。下次找做法不同的人，就同一步骤再问一次。')
    case '现有做法够用':
      return insight('原有做法已经能解决这次的问题。', '保留这个反例，下次比较任务规模或分工改变时的做法。')
    case '愿意再聊':
      return insight('愿意交流，具体需求和联系时间还要分别确认。', '只按双方已约好的方式继续，准备一个待核实的问题。')
    case '希望试用':
      return insight('有试用意愿，实际使用结果还未知。', '准备脱敏的试用样例。仅在对方愿意时，观察哪一步需要帮助。')
  }
  const result = visitResult(visit)
  if (result.purpose === 'conversation') {
    if (result.goal === '探讨合作')
      return insight('先分清双方各自能做的事和已经确认的分工。', '列出一个能独立完成的小任务，约定后再一起试。')
    if (result.goal === '验证产品')
      return result.tried
        ? insight('已记录自愿体验，能否替代原有做法仍待验证。', '对比体验和原流程，找一步仍需重复操作的地方。')
        : insight('一次经历能说明具体做法，还不能代表普遍需求。', '下次用同一个问题寻找原方法已经够用的反例。')
    return insight('这是一条个人经历，先分清原话和自己的解释。', '下次约一位职责不同的人，核实同一环节的做法。')
  }
  if (result.purpose === 'research')
    return result.evidenceCount
      ? insight('记录的证据只适用于这次调研。', '把具体做法和结果分开，再找一个反例。')
      : insight('目前没有可核对的证据条数。', '用最近一次经历核实具体步骤，另记证据条数。')
  if (!result.reach)
    return insight('本次只记录了现场情况，无法判断交流结果。', '先确认场地规则和合适时段。')
  if (result.leads)
    return insight('有人明确同意后续联系，效果仍需复测。', '只跟进已同意的人，核实下一次要解决的问题。')
  if (result.trials)
    return insight('体验记录只能说明参与情况。', '下次问清哪一步不好用，再决定要改什么。')
  return insight('暂时没有体验反馈。', '下次先问最近一次的做法，听完再单独征求体验意愿。')
}

export function nextLabel(visit: Visit) {
  return visit.feedback === '明确拒绝' || visit.feedback === '当下没空'
    ? '原备注（不安排联系）' : '下一步'
}

function suggest(visits: Visit[], counts: ReturnType<typeof totals>) {
  const blocked = visits.find((item) => item.feedback === '场地受限')
  if (blocked) return `先与「${blocked.spotName}」确认场地许可，未获同意就换点。`
  const latest = visits[visits.length - 1]
  if (latest.feedback === '明确拒绝' || latest.feedback === '当下没空') return reviewForVisit(latest).action
  const example = visits.find((item) => {
    const result = visitResult(item)
    return result.purpose === 'pitch' && result.leads > 0 && item.feedback !== '明确拒绝' && item.feedback !== '当下没空'
  })
  if (example) {
    return `只跟进「${example.spotName}」同意联系的人，复访时用相同开场再试一次。`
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
  return '先问对方最近一次遇到这个问题的场景，再单独征求 30 秒体验的许可。'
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
    const conversation = [...items].reverse().find((v) => v.purpose === 'conversation')
    const suggestion = [
      pitch.length && '推广体验 · ' + suggest(pitch, counts),
      research.length && '市场调研 · ' + suggest(research, counts),
      conversation && '现场见闻 · ' + reviewForVisit(conversation).action,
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
  if (result.purpose === 'conversation') return '见闻 · ' + visitLabel(visit)
  if (result.purpose === 'research') {
    const evidence = result.evidenceCount == null ? '未记录' : result.evidenceCount + ' 条'
    return `市场调研 · 触达 ${result.reach} 人 · 需求证据 ${evidence}`
  }
  return `推广体验 · 触达 ${result.reach} 人 · 体验 ${result.trials} 人 · 有效线索 ${result.leads} 条`
}

export function visitPoint(item: Visit) {
  return item.areaName && item.areaName !== item.spotName
    ? `${item.areaName} / ${item.spotName}`
    : item.spotName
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
  if (counts.conversations) lines.push(`现场见闻 ${counts.conversations} 条`)
  return lines
}

export function validationLines(item: Visit, scope: Visit[]) {
  const result = validationFor(item, scope)
  const lines = item.hypothesis ? [`  - 原假设（${item.hypothesis.origin}）　${plain(item.hypothesis.text)}`] : []
  if (result) {
    lines.push(`  - 同选点核对　${evidenceCount(result)}。${result.finding}`,
      `  - 仍待验证　${plain(result.unknown)}`,
      `  - 本地建议　可请教${plain(result.check.person)}。下一问　${plain(result.check.question)}`,
      `  - 另行征得同意后　${plain(result.experiment)}`)
  }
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
    `# ${plain(first.productName || '不带产品')} 走访日报 · ${plain(first.date)}`,
    '',
    `> ${source}。${formula}各次记录累加，未跨场次去重。`,
    '',
    `走访 ${regions.length} 个区域，共 ${visits.length} 次`,
    '',
    summaryLines(counts).join('\n\n'),
    '',
    counts.conversations === visits.length
      ? '这些见闻只反映本次交流，分享前请去掉身份信息。'
      : '以下结果只描述本次走访，客群和话术效果仍需复测。',
  ]
  for (const region of regions) {
    lines.push('', `## ${plain(region.name)}`, '', summaryLines(region).join('\n\n'), '')
    for (const item of region.visits) {
      lines.push(`- ${plain(item.time)} **${plain(visitPoint(item))}** · ${plain(visitMetrics(item))}`)
      const feedback = [item.feedback, item.note].map(plain).filter(Boolean).join(' · ')
      if (feedback) lines.push(`  - 反馈　${feedback}`)
      if (item.opening.trim()) lines.push(`  - 参考开场　${plain(item.opening)}`)
      if (item.purpose === 'conversation' && item.question) lines.push(`  - 当时的追问　${plain(item.question)}`)
      if (item.next.trim()) lines.push(`  - ${nextLabel(item)}　${plain(item.next)}`)
      const review = reviewForVisit(item)
      lines.push('  - 复盘（本地推断）　' + review.finding + ' ' + review.action)
      lines.push(...validationLines(item, region.visits))
    }
    lines.push('', `**明日建议**　${plain(region.suggestion)}`)
  }
  return lines.join('\n')
}
