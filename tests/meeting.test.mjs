import assert from 'node:assert/strict'
import { test } from 'node:test'
import { places, products } from '../src/data.ts'
import { captureRecording, restoreSelection, visitDestination } from '../src/location.ts'
import { makeStop, planKey, planProgress } from '../src/planning.ts'
import { buildStrategy, meetingGuide } from '../src/strategy.ts'
import { buildReport, filterVisits, markerStatus, otherVisits, summarize, visitMetrics, visitResult } from '../src/visits.ts'
import { buildWeeklyReport, summarizeWeek } from '../src/weekly.ts'

const place = places.find((p) => p.id === 'sh-mosu')
const flow = products.find((p) => p.id === 'flowpilot')
const voice = products.find((p) => p.id === 'voicebox')
const study = products.find((p) => p.id === 'studybuddy')
const spotName = '创业团队会客区'
const date = '2026-12-26'
const shared = {
  date, time: '11:00:00', source: 'demo', city: place.city, district: place.district,
  areaName: place.name, placeId: place.id, spotKind: 'candidate', spotName,
  purpose: 'conversation', feedback: '新发现', next: '',
}
const finding = {
  ...shared, id: 'industry', productId: '', productName: '', goal: '了解行业',
  note: '对方先排练了接待过程。', opening: meetingGuide(place, '了解行业').opening,
  question: meetingGuide(place, '了解行业').followUp,
}
const example = {
  ...shared, id: 'validate', productId: flow.id, productName: flow.name, goal: '验证产品',
  opening: meetingGuide(place, '验证产品', flow).opening, tried: true,
  question: meetingGuide(place, '验证产品', flow).followUp,
  feedback: '反例', note: '已分配负责人，需要重复录入', next: '下次核实录入步骤',
}

test('同日切换只给出其他产品与来源的条数，旧记录、跨日、未知产品和当前筛选不混入', () => {
  const records = [
    finding, example, { ...example, id: 'other', source: 'amap' }, { ...finding, id: 'again' },
    { ...finding, date: undefined }, { ...finding, date: '2026-12-25' }, { ...finding, productId: 'unavailable' },
  ]
  const snapshot = structuredClone(records)
  const groups = otherVisits(records, date, flow.id, 'demo', products)
  assert.deepEqual(groups, [
    { source: 'demo', product: undefined, count: 2 },
    { source: 'amap', product: flow, count: 1 },
  ])
  assert.doesNotMatch(JSON.stringify(groups), /重复录入|会客区|接待过程/)
  assert.equal(filterVisits(records, date, flow.id, 'demo').length, 1)
  assert.equal(summarizeWeek(records, date, flow.id, 'demo').visits.length, 1)
  assert.deepEqual(records,snapshot)
})

test('无产品可选三种见面目的，三句提词各有用途，不带默认产品或试用假设', () => {
  const original = structuredClone(place)
  const guides = ['了解行业', '验证产品', '探讨合作'].map((goal) => meetingGuide(place, goal))
  assert.equal(new Set(guides.map((g) => g.opening)).size, 3)
  for (const { opening, followUp, recap, example } of guides) {
    assert.match(opening, /现在.*(方便|有空)/)
    assert.equal(opening.match(/？/g)?.length, 1)
    assert.equal(followUp.match(/？/g)?.length, 1)
    assert.match(recap, /记下/)
    assert.equal(example, undefined)
    assert.doesNotMatch([opening, followUp, recap].join(' '), /FlowPilot|VoiceBox|StudyBuddy|加微信|扫码|购买/)
  }
  assert.match(guides[0].followUp, /路演/)
  assert.match(guides[2].followUp, /上次.*合作/)
  assert.deepEqual(place, original)
})

test('验证产品先问真实经历，只给带产品的验证场景附上本地体验动作', () => {
  const guide = meetingGuide(place, '验证产品', flow)
  assert.match(guide.followUp, /最近一次.*路演.*客户/)
  assert.match(guide.example, /虚构.*改到周四/)
  assert.match(guide.recap, /反例/)
  assert.match(meetingGuide(place, '验证产品', voice).followUp, /视频/)
  assert.match(meetingGuide(place, '验证产品', study).followUp, /新人/)
  assert.equal(meetingGuide(place, '了解行业', flow).example, undefined)
  assert.equal(meetingGuide(place, '探讨合作', voice).example, undefined)
  const custom = { ...flow, id: 'custom-1', hook: '改一个交接日期', pain: '假定人人都会漏单' }
  const local = meetingGuide(place, '验证产品', custom)
  assert.doesNotMatch(local.opening + local.followUp, /人人都会漏单/)
  assert.match(local.example, /改一个交接日期/)
})

test('无产品沿用真实选点，不补模拟场所，不以同名地标臆测客户或路演', () => {
  const remote = { ...place, source: 'amap', id: 'amap-121-31', poIs: [], rawPois: [] }
  const neutral = buildStrategy(remote)
  assert.deepEqual(neutral.micro, [])
  assert.match(neutral.evidence, /缺少/)
  assert.doesNotMatch(meetingGuide(remote, '了解行业').followUp, /路演/)
  assert.equal(meetingGuide(remote, '验证产品', flow).example, undefined)
  assert.equal(captureRecording(remote, '', neutral, '', 'conversation'), undefined)
  const guide = meetingGuide(remote, '探讨合作')
  const snap = captureRecording(remote, '', neutral, '', 'conversation', guide)
  assert.equal(snap.point, remote)
  assert.equal(snap.spotKind, 'center')
})

test('提词和见闻快照保留目的与候选点，两次走访均能按足迹恢复原站', () => {
  for (const [item, product] of [[finding, undefined], [example, flow]]) {
    const card = buildStrategy(place, product)
    const guide = meetingGuide(place, item.goal, product, card)
    const snap = captureRecording(place, item.productId, card, spotName, 'conversation', guide)
    assert.equal(snap.point.name, spotName)
    assert.equal(snap.guide.goal, item.goal)
    assert.equal(snap.guide.opening, item.opening)
    const target = visitDestination(item, visitResult(item).purpose)
    const selection = restoreSelection(target, place, [...card.micro].reverse())
    assert.equal(target.goal, item.goal)
    assert.equal(selection.spotName, spotName)
    assert.equal(selection.purpose, 'conversation')
    assert.equal(restoreSelection(target, place, []), null)
  }
  assert.notEqual(planKey(date, '', 'demo'), planKey(date, flow.id, 'demo'))
  const plan = { stops: [makeStop(place, spotName, '')] }
  assert.equal(planProgress(plan, [finding]).completed, 1)
})

test('不带产品和带产品分开筛选，足迹和导出可查原话，明确体验前不显示已参与', () => {
  const visits = [finding, example, { ...example, source: 'amap' }]
  assert.deepEqual(filterVisits(visits, date, '', 'demo'), [finding])
  assert.deepEqual(filterVisits(visits, date, flow.id, 'demo'), [example])
  assert.doesNotMatch(visitMetrics({ ...example, tried: undefined }), /已自愿体验/)
  assert.equal(markerStatus(example), 'none')
  const report = buildReport([finding])
  assert.match(report, /不带产品/)
  assert.match(report, /了解行业/)
  assert.ok(report.includes(finding.note))
  assert.ok(report.includes(finding.question))
  assert.doesNotMatch(report, /FlowPilot|线索率|需求证据|NaN|undefined/)
  const week = summarizeWeek(visits, date, flow.id, 'demo')
  assert.equal(week.conversations, 1)
  assert.equal(week.pitchVisits, 0)
  assert.equal(week.research.visits, 0)
  assert.equal(week.regions[0].counter, example)
  const text = buildWeeklyReport(week)
  for (const field of ['验证产品', '已自愿体验', '反例线索', example.question, example.note, example.next]) {
    assert.ok(text.includes(field))
  }
  assert.ok(!text.includes(finding.note))
  assert.doesNotMatch(text, /线索率|需求证据|NaN|undefined/)
})

test('原追问按文本导出，不能插入标题或链接，也不回填已经丢失的历史问题', () => {
  const edit = { ...example, question: '怎么做？\n# 标题 [外链](https://example.org)' }
  const result = summarizeWeek([edit], date, flow.id, 'demo')
  for (const report of [buildReport([edit]), buildWeeklyReport(result)]) {
    assert.match(report, /当时的追问/)
    assert.doesNotMatch(report, /\n# 标题|\[外链\]\(/)
  }
  assert.doesNotMatch(buildReport([{ ...finding, question: undefined }]), /当时的追问/)
})

test('与旧打卡混合时，见闻单独计数，不增加推广、调研或体验数字', () => {
  const pitch = { ...shared, productId: flow.id, productName: flow.name, purpose: 'pitch', reach: 10, trials: 3, leads: 2 }
  const research = { ...pitch, purpose: 'research', reach: 10, evidenceCount: 3 }
  const legacy = { ...pitch, purpose: undefined, opening: '市场调研 · 已有经历', reach: 0 }
  const rows = [pitch, research, legacy, example]
  for (const totals of [summarize(rows), summarizeWeek(rows, date, flow.id, 'demo')]) {
    assert.equal(totals.conversations, 1)
    assert.deepEqual([totals.pitchVisits, totals.reach, totals.trials, totals.leads, totals.rate], [1, 10, 3, 2, 20])
    assert.deepEqual(totals.research, { visits: 2, reach: 10, evidenceCount: 3, unreported: 1 })
  }
})
