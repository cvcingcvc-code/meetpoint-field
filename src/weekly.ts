import type { Visit } from './types'
import { stopKey } from './planning.ts'
import { filterVisits, localDate, plain, reviewForVisit, summarize, summaryLines, totals, visitLabel, visitPoint, validationLines } from './visits.ts'

// 以设备本地的自然日为单位。跨夏令时，两个中午可能相差 23 或 25 小时。
function datesEndingOn(endDate: string) {
  const cursor = new Date(`${endDate}T12:00:00`)
  if (!Number.isFinite(cursor.getTime()) || localDate(cursor) !== endDate) return []
  cursor.setDate(cursor.getDate() - 6)
  return Array.from({ length: 7 }, () => {
    const date = localDate(cursor)
    cursor.setDate(cursor.getDate() + 1)
    return date
  })
}

// 点位沿用计划的“选点 + 候选名称”口径，不能用行政区名代替站点。
function reviewRegion(region: ReturnType<typeof summarize>['regions'][number]) {
  const groups = new Map<string, Visit[]>()
  for (const v of region.visits) {
    const key = stopKey({ placeId: v.placeId || v.areaName, spotName: v.spotName })
    const rows = groups.get(key)
    if (rows) rows.push(v)
    else groups.set(key, [v])
  }
  const spots = Array.from(groups, ([id, visits]) => ({
    id, name: visitPoint(visits[0]), visits, ...totals(visits),
  }))
  const latest = [...region.visits].reverse()
  const feedback = latest.filter((v) => v.note?.trim() || (v.feedback && v.feedback !== '暂无反馈'))
  // 仅使用走访者主动标记的反例。没有标记时，不从自由文本推断立场。
  const counter = latest.find((v) => ['现有做法够用', '场景不符', '反例'].includes(v.feedback))
  const action = latest.find((v) => v.next?.trim() && v.feedback !== '明确拒绝' && v.feedback !== '当下没空')
  const question =
    latest[0].feedback === '明确拒绝' || latest[0].feedback === '当下没空'
      ? '先尊重这次交流的边界。下次如何在开口前确认另一位参与者的意愿？'
      : region.conversations && !region.pitchVisits && !region.research.visits
      ? '下一次想向谁核实这条见闻？什么经历会让你改变看法？'
      : counter
        ? '另约一位做法不同的人，复盘同一任务。现有方法在哪些情况下已够用，哪一步仍需改进？'
        : '下一次能否找到一个现有方法已够用的反例？请对方还原上一次的具体步骤。'
  return { ...region, spots, recent: feedback.slice(0, 3), counter, action, question }
}

export function feedbackText(item: Visit) {
  return [item.feedback === '暂无反馈' ? '' : item.feedback, item.note?.trim()].filter(Boolean).join(' · ')
}

export function summarizeWeek(
  visits: Visit[],
  endDate: string,
  productId: string,
  source: Visit['source'],
) {
  const days = datesEndingOn(endDate).map((date) => {
    const rows = filterVisits(visits, date, productId, source)
    return { date, visits: rows, ...summarize(rows) }
  })
  const rows = days.flatMap((day) => day.visits)
  const summary = summarize(rows)
  return {
    startDate: days[0]?.date ?? '',
    endDate,
    days,
    activeDays: days.filter((day) => day.visits.length).length,
    visits: rows,
    ...summary,
    regions: summary.regions.map(reviewRegion),
  }
}

export type WeekSummary = ReturnType<typeof summarizeWeek>
type Row = Omit<ReturnType<typeof summarize>, 'regions'> & { visits: Visit[] }

function table(week: WeekSummary, heading: string, groups: [string, Row][]) {
  const headers = [heading, '打卡次数']
  if (week.pitchVisits) headers.push('推广触达', '体验', '有效线索', '线索率')
  if (week.research.visits) headers.push('调研触达', '需求证据')
  if (week.conversations) headers.push('现场见闻')
  const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`
  const lines = [row(headers), row(headers.map(() => '---'))]
  for (const [name, counts] of groups) {
    const cells: (string | number)[] = [plain(name), counts.visits.length]
    if (week.pitchVisits) {
      const { pitchVisits, reach, trials, leads, rate } = counts
      if (pitchVisits) cells.push(reach, trials, leads, reach ? rate + '%' : '—')
      else cells.push('—', '—', '—', '—')
    }
    if (week.research.visits) {
      const { visits, reach, evidenceCount, unreported } = counts.research
      if (!visits) cells.push('—', '—')
      else if (unreported === visits) cells.push(reach, '未记录')
      else cells.push(reach, unreported ? `${evidenceCount}（另有 ${unreported} 次未记录）` : evidenceCount)
    }
    if (week.conversations) cells.push(counts.conversations)
    lines.push(row(cells))
  }
  return lines.join('\n')
}

export function buildWeeklyReport(week: WeekSummary): string {
  const { visits, regions, days, startDate, endDate, activeDays } = week
  if (!visits.length) return '近 7 天暂无走访记录。'
  const last = visits[visits.length - 1]
  const source = last.source === 'demo' ? '演示数据，仅供演练' : '高德选点，成果由走访者填写'
  const formula = week.pitchVisits ? '推广线索率 = 有效线索总数 ÷ 推广触达总人数。' : ''
  const lines = [
    `# ${plain(last.productName || '不带产品')} 走访周报 · ${startDate} 至 ${endDate}`,
    '',
    `> ${source}。按场次累计，未跨场次去重。${formula}样本仅反映已记录的走访。分享前请去除身份信息。`,
    '',
    `走访 ${activeDays} 天 · ${regions.length} 个区域 · ${visits.length} 次打卡`,
    '',
    ...summaryLines(week).map((line) => '- ' + line),
    '',
    '## 区域对比',
    '',
    table(week, '区域', regions.map((region) => [region.name, region])),
    '',
    '## 点位明细',
    '',
    table(week, '区域 / 点位', regions.flatMap((r) =>
      r.spots.map((s): [string, Row] => [r.name + ' / ' + s.name, s]))),
    '',
    '## 每日记录',
    '',
    table(week, '日期', days.map((day) => [day.date, day])),
    '',
    '## 现场反馈与下周建议',
  ]
  for (const region of regions) {
    lines.push('', `### ${plain(region.name)}`, '')
    const { counter, action } = region
    if (!region.recent.length) lines.push('暂无现场反馈。')
    const highlights = counter && !region.recent.includes(counter) ? [...region.recent, counter] : region.recent
    for (const item of highlights) {
      const purpose = plain(visitLabel(item))
      const tag = item === counter ? '**反例线索**　' : ''
      lines.push(`- ${tag}${item.date} · ${plain(visitPoint(item))} · ${purpose} · ${plain(feedbackText(item))}`)
      if (item.purpose === 'conversation' && item.question) lines.push(`  - 当时的追问　${plain(item.question)}`)
      lines.push('  - 复盘（本地推断）　' + reviewForVisit(item).finding)
      lines.push(...validationLines(item, region.visits))
    }
    if (action) lines.push('', `**记录的下一步**　${action.date} · ${plain(visitPoint(action))} · ${plain(action.next)}`)
    lines.push('', `**下周建议**　${region.question}`)
    if (region.recent.length) lines.push('', plain(region.suggestion))
  }
  return lines.join('\n')
}
