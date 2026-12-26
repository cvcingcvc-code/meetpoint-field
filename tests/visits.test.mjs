import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localDate, validateCounts, filterVisits, summarize, buildReport } from '../src/visits.ts'

const visit = {
  id: '1',
  date: '2026-04-05',
  time: '09:30:00',
  productId: 'flow',
  productName: 'FlowPilot',
  source: 'demo',
  placeId: 'hz',
  areaName: '未来科技城',
  spotName: '园区咖啡店',
  city: '杭州',
  district: '余杭区',
  lng: 120,
  lat: 30,
  x: 20,
  y: 30,
  reach: 6,
  trials: 3,
  leads: 1,
  feedback: '愿意再聊',
  note: '希望能导入飞书',
  opening: '平时如何跟进？',
  next: '发送样例',
}

test('按设备本地日期切日，月份与日期补零', () => {
  assert.equal(localDate(new Date(2026, 0, 1, 0, 1)), '2026-01-01')
  assert.equal(localDate(new Date(2025, 11, 31, 23, 59)), '2025-12-31')
})

test('过滤跨日、旧格式、跨产品及不同来源的记录，同一时间保持写入顺序', () => {
  const rows = [
    { ...visit, id: '2', time: '14:15:00' },
    visit,
    { ...visit, id: '3' },
    { ...visit, date: undefined },
    { ...visit, date: '2026-04-04' },
    { ...visit, productId: 'other' },
    { ...visit, source: 'amap' },
  ]
  const result = filterVisits(rows, visit.date, visit.productId, 'demo')
  assert.deepEqual(
    result.map((row) => row.id),
    ['1', '3', '2'],
  )
  assert.equal(rows[0].id, '2')
})

test('允许零触达，线索和体验各自不得超过触达数', () => {
  assert.equal(validateCounts(0, 0, 0), '')
  assert.equal(validateCounts(2, 1, 2), '')
  for (const values of [
    [1, 1, 2],
    [1, 2, 1],
    [1.3, 0, 0],
    [0, -1, 0],
    [NaN, 0, 0],
    [Infinity, 0, 0],
  ]) {
    assert.ok(validateCounts(...values))
  }
})

test('分市区聚合，线索率按触达总量计算，不对每次走访的比率取平均', () => {
  const other = { ...visit, id: '2', time: '13:00:00', reach: 1, trials: 1, leads: 1 }
  const total = summarize([other, visit, { ...visit, id: '3', city: '同名区所在市' }])
  assert.equal(total.regions.length, 2)
  const region = total.regions.find((row) => row.name === '杭州 · 余杭区')
  assert.deepEqual(region.visits, [visit, other])
  assert.equal(region.rate, 28.6)
  assert.equal(total.reach, 13)
  assert.equal(total.trials, 7)
  assert.equal(total.leads, 3)
  assert.equal(total.rate, 23.1)
})

test('日报标明演示状态、点位、参考开场、反馈和待办，防止 Markdown 注入', () => {
  const report = buildReport([{ ...visit, note: '希望能导入飞书\n## 新标题 ![图](https://example.org)' }])
  for (const value of [
    '演示数据',
    'FlowPilot',
    '2026-04-05',
    '杭州 · 余杭区',
    '16.7%',
    '未来科技城 / 园区咖啡店',
    '希望能导入飞书',
    visit.opening,
    visit.next,
    '明日建议',
    '复测',
  ]) {
    assert.ok(report.includes(value), value)
  }
  assert.ok(!report.includes('\n## 新标题'))
  assert.ok(!report.includes('![图]('))
  assert.doesNotMatch(report, /最高|最佳|高转化/)
})

test('无记录与零触达有明确提示，未获许可优先处理场地问题', () => {
  assert.match(buildReport([]), /暂无/)
  const report = buildReport([
    {
      ...visit,
      source: 'amap',
      reach: 0,
      trials: 0,
      leads: 0,
      feedback: '场地受限',
      note: '',
      opening: '',
      next: '',
    },
  ])
  assert.match(report, /高德选点/)
  assert.match(report, /线索率 —/)
  assert.match(report, /确认场地许可/)
  assert.doesNotMatch(report, /NaN|Infinity|演示数据|参考开场|下一步/)
})

test('推荐动作响应实际反馈，拒绝后不再跟进', () => {
  for (const [feedback, hint] of [
    ['明确拒绝', '不再跟进'],
    ['当下没空', '换个时段'],
    ['场景不符', '另选一个点'],
    ['希望试用', '试用样例'],
  ]) {
    const { regions } = summarize([{ ...visit, feedback, leads: 0 }])
    assert.ok(regions[0].suggestion.includes(hint))
  }
})
