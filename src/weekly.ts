import type { Visit } from './types'
import { filterVisits, localDate, plain, summarize, summaryLines, visitResult } from './visits.ts'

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
  return {
    startDate: days[0]?.date ?? '',
    endDate,
    days,
    activeDays: days.filter((day) => day.visits.length).length,
    visits: rows,
    ...summarize(rows),
  }
}

export type WeekSummary = ReturnType<typeof summarizeWeek>
type Row = Omit<ReturnType<typeof summarize>, 'regions'> & { visits: Visit[] }

function table(week: WeekSummary, heading: string, groups: [string, Row][]) {
  const headers = [heading, '打卡次数']
  if (week.pitchVisits) headers.push('推广触达', '体验', '有效线索', '线索率')
  if (week.research.visits) headers.push('调研触达', '需求证据')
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
    `# ${plain(last.productName)} 走访周报 · ${startDate} 至 ${endDate}`,
    '',
    `> ${source}。按场次累计，未跨场次去重。${formula}样本仅反映已记录的走访。`,
    '',
    `走访 ${activeDays} 天 · ${regions.length} 个区域 · ${visits.length} 次打卡`,
    '',
    ...summaryLines(week).map((line) => '- ' + line),
    '',
    '## 区域对比',
    '',
    table(week, '区域', regions.map((region) => [region.name, region])),
    '',
    '## 每日记录',
    '',
    table(week, '日期', days.map((day) => [day.date, day])),
    '',
    '## 现场反馈与下周建议',
  ]
  for (const region of regions) {
    lines.push('', `### ${plain(region.name)}`, '')
    const feedback = region.visits.filter((v) => v.note?.trim() || (v.feedback && v.feedback !== '暂无反馈'))
    if (!feedback.length) lines.push('暂无现场反馈。')
    if (feedback.length > 3) lines.push('最近 3 条反馈', '')
    for (const item of feedback.slice(-3)) {
      const purpose = visitResult(item).purpose === 'research' ? '调研' : '推广'
      const text = [item.feedback === '暂无反馈' ? '' : item.feedback, item.note].filter(Boolean).join(' · ')
      lines.push(`- ${item.date} · ${plain(item.spotName)} · ${purpose} · ${plain(text)}`)
    }
    lines.push('', `**下周建议**　${plain(region.suggestion)}`)
  }
  return lines.join('\n')
}
