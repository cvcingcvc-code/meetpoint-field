import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeWeek, buildWeeklyReport } from '../src/weekly.ts'

const common = {
  date: '2026-01-03', time: '09:10:00', source: 'amap',
  productId: 'flow', productName: 'FlowPilot',
  city: '上海', district: '浦东新区', spotName: '科技园',
  feedback: '愿意再聊', note: '希望可以批量导入', opening: '', next: '',
  reach: 10,
}
const pitch = { ...common, id: '1', purpose: 'pitch', trials: 3, leads: 2 }
const research = { ...common, id: '2', purpose: 'research', evidenceCount: 3 }
const week = (visits, end = common.date) => summarizeWeek(visits, end, common.productId, common.source)

test('跨年七个本地自然日包含首尾，同产品、同来源才入表，原打卡数组不变', () => {
  const first = { ...pitch, id: '3', date: '2025-12-28', time: '22:00:00' }
  const second = { ...research, time: '08:00:00' }
  const rows = [
    pitch, first, second,
    { ...pitch, date: '2025-12-27' },
    { ...pitch, date: '2026-01-04' },
    { ...pitch, date: undefined },
    { ...pitch, source: 'demo' },
    { ...pitch, productId: 'other' },
  ]
  const result = week(rows)
  assert.equal(result.startDate, first.date)
  assert.equal(result.endDate, pitch.date)
  assert.equal(result.activeDays, 2)
  assert.equal(result.days.length, 7)
  assert.deepEqual(result.days.map((day) => day.visits.length), [1, 0, 0, 0, 0, 0, 2])
  assert.deepEqual(result.visits, [first, second, pitch])
  assert.deepEqual(result.regions[0].visits, result.visits)
  assert.equal(rows[0], pitch)
})

test('闰日和夏令时切换保留正确日期，无效日期不静默滚动到其他月份', () => {
  assert.equal(week([], '2024-03-06').startDate, '2024-02-29')
  assert.equal(week([], '2026-03-10').startDate, '2026-03-04')
  assert.equal(week([], '2026-11-02').startDate, '2026-10-27')
  assert.equal(week([], '2026-02-29').days.length, 0)
  assert.match(buildWeeklyReport(week([])), /暂无走访记录/)
})

test('同区跨天累加推广触达，调研人数不稀释线索率，同名异地分开', () => {
  const yesterday = { ...pitch, id: '3', date: '2026-01-02', reach: 2, trials: 1, leads: 1 }
  const other = { ...research, id: '4', city: '其他城市', evidenceCount: 5 }
  const result = week([yesterday, pitch, research, other])
  assert.equal(result.regions.length, 2)
  assert.equal(result.pitchVisits, 2)
  assert.equal(result.rate, 25)
  assert.equal(result.research.reach, 20)
  assert.equal(result.research.evidenceCount, 8)
  assert.equal(result.days[6].rate, 20)
  const report = buildWeeklyReport(result)
  assert.match(report, /高德选点/)
  assert.match(report, /上海 · 浦东新区 \| 3 \| 12 \| 4 \| 3 \| 25% \| 10 \| 3/)
  assert.match(report, /2026-01-03 \| 3 \| 10 \| 3 \| 2 \| 20% \| 20 \| 8/)
  assert.match(report, /希望可以批量导入/)
  assert.match(report, /下周建议/)
})

test('纯调研保留旧版缺失证据和真实零值的区别，不展示推广指标', () => {
  const legacy = { ...pitch, purpose: undefined, opening: '市场调研 · 原来的方法是什么？' }
  const report = buildWeeklyReport(week([legacy]))
  assert.match(report, /需求证据 未记录/)
  assert.doesNotMatch(report, /线索率|有效线索|只跟进/)
  const mixed = buildWeeklyReport(week([legacy, { ...research, evidenceCount: 0 }]))
  assert.match(mixed, /需求证据 0 条（另有 1 次未记录）/)
  assert.doesNotMatch(mixed, /NaN|undefined|Infinity/)
})

test('零触达不算成零转化，最近反馈按日期优先，未填反馈不生成原声', () => {
  const observation = { ...pitch, reach: 0, trials: 0, leads: 0, note: '', feedback: '暂无反馈' }
  const report = buildWeeklyReport(week([observation]))
  assert.match(report, /线索率 —/)
  assert.match(report, /暂无现场反馈/)
  assert.doesNotMatch(report, /0%|NaN|Infinity|undefined/)
  const previous = { ...observation, date: '2026-01-02', time: '23:00:00', feedback: '当下没空' }
  const result = week([{ ...observation, feedback: '明确拒绝' }, previous])
  assert.match(result.regions[0].suggestion, /不再跟进/)
})

test('标注模拟来源，Markdown 表格、标题和反馈不执行用户输入', () => {
  const demo = {
    ...pitch, source: 'demo', productName: '产品\n## 标题',
    district: '测试|区', note: '一行\n![图](https://example.org)',
  }
  const report = buildWeeklyReport(summarizeWeek([demo], demo.date, demo.productId, 'demo'))
  assert.match(report, /演示数据/)
  assert.ok(report.includes('测试\\|区'))
  assert.doesNotMatch(report, /\n## 标题|!\[图\]\(/)
})

test('两日推广按总量得到 25%，第七天有效，第八天、其他产品和来源排除', () => {
  const prior = { ...pitch, date: '2026-01-02', reach: 2, trials: 1, leads: 1 }
  const boundary = { ...research, date: '2025-12-28', reach: 0, evidenceCount: 0 }
  const result = week([pitch, research, prior, boundary, { ...pitch, date: '2025-12-27' },
    { ...pitch, productId: 'other' }, { ...pitch, source: 'demo' }])
  assert.deepEqual([result.reach, result.trials, result.leads, result.rate], [12, 4, 3, 25])
  assert.deepEqual([result.research.reach, result.research.evidenceCount], [10, 3])
  assert.equal(result.activeDays, 3)
  assert.equal(result.days[6].rate, 20)
  assert.equal(result.days[0].visits[0], boundary)
  assert.equal(week([prior]).activeDays, 1)
})

test('同属浦东新区的点位分开，重复站点合并，保留早于最近三条的反例与下一步，所有用户文本转义', () => {
  const a = { ...pitch, placeId: 'sh-tech', areaName: '张江科学城', spotName: '服务站' }
  const b = { ...pitch, placeId: 'sh-expo', areaName: '上海世博展览馆', spotName: '服务站' }
  const counter = { ...a, feedback: '现有做法够用', note: '负责人已分好，仍要重复录入', next: '对照两组不同方法' }
  const rows = [counter, a, a, b]
  const summary = week(rows)
  assert.equal(summary.regions.length, 1)
  const [region] = summary.regions
  assert.deepEqual(region.spots.map((s) => [s.name, s.reach]), [['张江科学城 / 服务站', 30], ['上海世博展览馆 / 服务站', 10]])
  assert.equal(region.counter, counter)
  assert.equal(region.action, counter)
  assert.deepEqual(region.recent, [b, a, a])
  const text = buildWeeklyReport(summary)
  for (const word of ['张江科学城', '上海世博展览馆', '反例线索', '重复录入', '对照两组不同方法']) assert.ok(text.includes(word))
  const bad = { ...a, next: '复测\n# 标题', spotName: '地点|1', areaName: '<img onerror=1>' }
  const escaped = buildWeeklyReport(week([bad]))
  assert.ok(escaped.includes('\\<img onerror=1\\> / 地点\\|1 · 复测 \\# 标题'))
  assert.doesNotMatch(escaped, /\n# 标题|(?<!\\)<img|地点\|1/)
})

test('备注中提及“反例”不能自动判定立场，明确拒绝的记录不作为跟进任务', () => {
  const r = week([{ ...research, note: '未见反例', feedback: '明确拒绝', next: '不该推送' }]).regions[0]
  assert.equal(r.counter, undefined)
  assert.equal(r.action, undefined)
})

test('近期反例只引用一次，保留调研用途、原声与走访者填写的下一步', () => {
  const record = { ...research, feedback: '反例', note: '会后就分好了负责人', next: '比较录入步骤' }
  const report = buildWeeklyReport(week([record]))
  assert.match(report, /反例线索.*科技园 · 调研 · 反例 · 会后就分好了负责人/)
  assert.equal(report.match(/会后就分好了负责人/g)?.length, 1)
  assert.match(report, /记录的下一步.*比较录入步骤/)
})
