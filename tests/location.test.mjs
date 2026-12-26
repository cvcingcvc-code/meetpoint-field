import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  candidateIndex,
  captureRecording,
  createPlaceQuery,
  planDestination,
  restoreSelection,
  visitDestination,
} from '../src/location.ts'
import { makeStop } from '../src/planning.ts'
import { buildStrategy, interview } from '../src/strategy.ts'
import { visitResult } from '../src/visits.ts'

const product = { id: 'flowpilot', audience: '销售负责人' }
const center = { lng: 120.01, lat: 30.28 }
const place = {
  ...center,
  id: 'amap-120.01-30.28',
  source: 'amap',
  name: '示例园区',
  city: '杭州',
  type: '产业园',
  radius: 500,
  poIs: [{ label: '办公', count: 2 }],
  rawPois: [
    { name: '园区东楼', type: '写字楼', lng: 120.011, lat: 30.281 },
    { name: '园区西楼', type: '写字楼', lng: 120.012, lat: 30.282 },
  ],
}
const card = buildStrategy(place, product)
const spot = card.micro[1]
const stop = makeStop(place, spot.name, card.peak)
const legacy = {
  ...stop, lng: spot.lng, lat: spot.lat, opening: '市场调研 · 最近一次呢？', trials: 1, leads: 1,
}

test('计划按原中心恢复第二站，不带用途；旧足迹恢复同一微点和调研用途，保留轨迹坐标', () => {
  const target = planDestination(stop)
  assert.deepEqual(target.center, center)
  const selected = restoreSelection(target, place, card.micro)
  assert.equal(selected.purpose, undefined)
  assert.equal(selected.spotName, '园区西楼')
  const visit = visitDestination(legacy, visitResult(legacy).purpose)
  assert.deepEqual(visit.center, center)
  assert.equal(legacy.lng, spot.lng)
  assert.deepEqual(restoreSelection(visit, place, card.micro), { ...selected, purpose: 'research' })
  assert.equal(visitDestination({ ...legacy, placeId: '未知选点' }, 'research').center, null)
})

test('切换用途和重排候选时按名称选中，提词与打卡快照保留当时的话术和微点', () => {
  const pitch = { ...card, micro: [...card.micro].reverse() }
  const research = interview(place, product, card)
  const selected = restoreSelection(planDestination(stop), place, pitch.micro)
  assert.equal(candidateIndex(pitch.micro, selected.spotName), 0)
  assert.equal(candidateIndex(research.micro, selected.spotName), 1)
  const recorded = captureRecording(place, product.id, research, selected.spotName, 'research')
  assert.equal(recorded.purpose, 'research')
  assert.equal(recorded.productId, product.id)
  assert.equal(recorded.point.name, '园区西楼')
  assert.equal(recorded.point.lng, spot.lng)
  assert.notEqual(recorded.card.opening, pitch.opening)
  assert.equal(recorded.card.opening, research.opening)
})

test('候选消失、区域或来源不符时不跳到第一站；无候选的中心打卡仍可用', () => {
  const target = planDestination(stop)
  const firstOnly = [card.micro[0]]
  assert.equal(restoreSelection(target, place, firstOnly), null)
  assert.equal(restoreSelection(target, { ...place, id: 'other' }, card.micro), null)
  assert.equal(restoreSelection(target, { ...place, source: 'demo' }, card.micro), null)
  assert.equal(captureRecording(place, product.id, { ...card, micro: firstOnly }, spot.name, 'pitch'), undefined)
  const noSpots = captureRecording(place, product.id, { ...card, micro: [] }, '', 'pitch')
  assert.equal(noSpots.point, place)
  assert.equal(restoreSelection({ ...target, spotName: place.name }, place, []), null)
})

test('中心足迹不受新名称和同名候选影响，明确选择微点后才改变打卡地点', () => {
  const original = { ...stop, spotName: place.name, ...center }
  const next = { ...place, name: '新园区名' }
  const micro = [{ ...spot, name: place.name }, spot]
  for (const visit of [original, { ...original, spotKind: 'center' }]) {
    const target = visitDestination(visit, 'research')
    assert.equal(restoreSelection(target, { ...next, source: 'demo' }, micro), null)
    assert.equal(restoreSelection(target, { ...next, id: 'other' }, micro), null)
    const restored = restoreSelection(target, next, micro)
    assert.equal(restored.spotName, null)
    assert.equal(candidateIndex(micro, restored.spotName), -1)
    const centerSnap = captureRecording(next, product.id, { ...card, micro }, restored.spotName, 'pitch')
    assert.equal(centerSnap.point, next)
    assert.equal(centerSnap.spotKind, 'center')
    const selected = captureRecording(next, product.id, { ...card, micro }, spot.name, 'pitch')
    assert.equal(selected.point, spot)
    assert.equal(selected.spotKind, 'candidate')
  }
})

test('明确的候选或坐标不符的旧足迹不能因与中心同名而定位到中心', () => {
  const original = { ...stop, spotName: place.name, ...center }
  for (const visit of [{ ...original, spotKind: 'candidate' }, { ...original, lng: spot.lng }]) {
    const target = visitDestination(visit, 'pitch')
    assert.equal(restoreSelection(target, place, []), null)
    const moved = { ...spot, name: place.name }
    assert.equal(restoreSelection(target, place, [moved]), null)
    const exact = { ...moved, lng: visit.lng, lat: visit.lat }
    assert.equal(restoreSelection(target, place, [exact]).spotName, place.name)
  }
})

test('定位失败或返回空结果时，当前地点和用途不变，结束等待', async () => {
  const busy = []
  const query = createPlaceQuery((value) => busy.push(value))
  const target = visitDestination(legacy, visitResult(legacy).purpose)
  const original = { place: { id: 'other' }, purpose: 'pitch', spotName: '原候选' }
  let selection = original
  let errors = 0
  const accept = (result) => {
    selection = restoreSelection(target, result, card.micro) ?? selection
  }
  const fail = () => errors++
  await query.run(async () => { throw new Error('模拟超时') }, accept, fail)
  await query.run(async () => undefined, accept, fail)
  assert.equal(selection, original)
  assert.equal(errors, 1)
  assert.deepEqual(busy, [true, false, true, false])
  await query.run(async () => place, accept, fail)
  assert.deepEqual(selection, { place, purpose: 'research', spotName: spot.name })
})

test('后发查询优先，已过期或主动取消的成功、失败回调均不覆盖新选点与用途', async () => {
  const events = []
  let busy = false
  const query = createPlaceQuery((value) => { busy = value })
  function pending(name) {
    const deferred = Promise.withResolvers()
    const done = query.run(() => deferred.promise, () => events.push(name), () => events.push('失败'))
    return { ...deferred, done }
  }
  const oldVisit = pending('旧调研')
  const oldPlan = pending('旧计划')
  const latest = pending('新选点')
  oldPlan.reject(new Error('已过期'))
  await oldPlan.done
  assert.equal(busy, true)
  latest.resolve(place)
  await latest.done
  oldVisit.resolve(place)
  await oldVisit.done
  const cancelled = pending('已切换用途')
  query.cancel()
  cancelled.resolve(place)
  await cancelled.done
  assert.equal(busy, false)
  assert.deepEqual(events, ['新选点'])
})

test('同名候选发生位移时不重定向足迹，也不算完成原计划。旧计划仍按名称恢复', async()=>{
  const { planProgress, readPlan } = await import('../src/planning.ts')
  const current = makeStop(place, spot.name, card.peak, spot)
  const plan = readPlan({ stops:[current] }, 'amap')
  assert.deepEqual(current.spotPoint,{lng:spot.lng,lat:spot.lat})
  const moved = { ...spot, lng: spot.lng + 0.002 }
  const visit = { ...legacy, spotKind:'candidate' }
  const target = visitDestination(visit,'research')
  for (const dest of [planDestination(current), target]) {
    assert.equal(restoreSelection(dest,place,[moved]),null)
    assert.equal(restoreSelection(dest,place,[spot]).spotName,spot.name)
  }
  assert.equal(restoreSelection(planDestination(stop),place,[moved]).spotName,spot.name)
  const other = {...visit,lng:moved.lng}
  assert.equal(planProgress(plan,[other]).completed,0)
  assert.equal(planProgress(plan,[other]).visited.size,1)
  assert.equal(planProgress(plan,[other,visit]).completed,1)
  assert.equal(planProgress(plan,[other,visit]).visited.size,2)
})
