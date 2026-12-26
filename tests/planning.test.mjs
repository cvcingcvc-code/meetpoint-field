import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addStop,
  makeStop,
  parseGoal,
  planKey,
  planProgress,
  readPlan,
  removeStop,
  stopKey,
} from '../src/planning.ts'
import { filterVisits } from '../src/visits.ts'

const goal = { target: 2, question: '上次怎么跟进？' }
const first = {
  placeId: 'hz-tech',
  areaName: '梦想小镇',
  city: '杭州',
  source: 'demo',
  lng: 0,
  lat: 0,
  spotName: '创业大街共享办公',
  peak: '午休',
}
const second = { ...first, spotName: '互联网村孵化中心' }
const plan = { goal, stops: [first, second] }
const visit = { ...first, id: '1', date: '2026-04-05', time: '12:00:00', productId: 'flowpilot', reach: 0 }

test('今日目标只接受正安全整数，验证问题可留空并去掉首尾空白', () => {
  assert.deepEqual(parseGoal('2', '  上次怎么跟进？  '), goal)
  assert.deepEqual(parseGoal('1', ''), { target: 1, question: '' })
  for (const target of ['', ' ', '0', '-1', '1.5', 'NaN', 'Infinity', '9007199254740992']) {
    assert.equal(parseGoal(target, ''), null, target)
  }
})

test('本地存储往返保留目标和顺序，部分缓存损坏时仍能读取其余同来源站点', () => {
  const key = planKey(visit.date, visit.productId, visit.source)
  const stored = JSON.parse(JSON.stringify({ [key]: plan }))
  assert.deepEqual(readPlan(stored[key], 'demo'), plan)
  assert.deepEqual(readPlan(undefined, 'demo'), { stops: [] })
  assert.deepEqual(readPlan({ goal, stops: null }, 'demo'), { goal, stops: [] })
  const mixed = [null, {}, first, { ...second, source: 'amap' }, { ...second, spotName: {} }]
  assert.deepEqual(readPlan({ goal: { target: -1 }, stops: mixed }, 'demo'), { stops: [first] })
})

test('计划按日期、产品和来源分开，其他范围的打卡不推进今日计划', () => {
  const others = [
    { ...visit, date: '2026-04-04' },
    { ...visit, productId: 'studybuddy' },
    { ...visit, source: 'amap' },
  ]
  const key = ({ date, productId, source }) => planKey(date, productId, source)
  for (const row of others) assert.notEqual(key(row), key(visit))
  const current = filterVisits(others, visit.date, visit.productId, visit.source)
  assert.equal(planProgress(plan, current).completed, 0)
})

test('读取缓存时去掉重复站点与损坏坐标，保留原顺序，重复项不会增加完成数', () => {
  const stops = [first, { ...first, peak: '下午' }, { ...second, lat: 92 }, { ...second, spotName: '' }, second]
  const loaded = readPlan({ goal, stops }, 'demo')
  assert.deepEqual(loaded, plan)
  assert.equal(planProgress(loaded, [visit]).completed, 1)
})

test('快照只保存回到走访点所需的信息，坐标取选点中心', () => {
  const center = { source: 'amap', lng: 120.01, lat: 30.28 }
  const place = {
    ...center,
    id: 'amap-120.01-30.28',
    name: first.areaName,
    city: first.city,
    rawPois: [{ name: first.spotName, lng: 120.012, lat: 30.282 }],
  }
  assert.deepEqual(makeStop(place, first.spotName, first.peak), { ...first, ...center, placeId: place.id })
})

test('同一区域可依次安排两站，重复加入不改变顺序，移除一站保留目标和原计划', () => {
  const empty = { goal, stops: [] }
  const both = addStop(addStop(empty, first), second)
  assert.deepEqual(empty.stops, [])
  assert.deepEqual(both, plan)
  assert.equal(stopKey({ ...first, peak: '傍晚' }), stopKey(first))
  assert.deepEqual(addStop(both, { ...first }), plan)
  assert.deepEqual(removeStop(both, { ...first }), { goal, stops: [second] })
  assert.deepEqual(both, plan)
})

test('零触达也算走访，重复打卡只完成一站，删掉该站全部足迹后进度回退', () => {
  const repeat = { ...visit, id: '2', reach: 5 }
  const next = { ...visit, id: '3', spotName: second.spotName }
  assert.equal(planProgress(plan, [visit]).completed, 1)
  assert.equal(planProgress(plan, [visit, repeat]).completed, 1)
  assert.equal(planProgress(plan, [visit, repeat, next]).completed, 2)
  assert.equal(planProgress(plan, [repeat, next]).completed, 2)
  assert.equal(planProgress(plan, [next]).completed, 1)
})

test('异地同名的计划外足迹可查到，但不抵扣计划站点', () => {
  const other = { ...visit, placeId: 'sh-tech', areaName: '张江科学城', city: '上海' }
  const { visited, completed } = planProgress(plan, [other])
  assert.deepEqual(visited, new Set([stopKey(other)]))
  assert.equal(visited.has(stopKey(first)), false)
  assert.equal(completed, 0)
})
