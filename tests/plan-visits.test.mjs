import assert from 'node:assert/strict'
import { test } from 'node:test'
import { planProgress } from '../src/planning.ts'
import { filterVisits, summarize, summaryLines } from '../src/visits.ts'

const stop = { placeId: 'park', spotName: '园区咖啡店', source: 'demo' }
const other = { ...stop, spotName: '园区展厅' }
const plan = { stops: [stop, other] }
const common = { ...stop, date: '2026-04-05', productId: 'flow', city: '杭州', district: '余杭区', reach: 10 }
const pitch = { ...common, id: 'p', time: '09:00:00', purpose: 'pitch', trials: 3, leads: 2 }
const research = { ...common, id: 'r', time: '10:00:00', purpose: 'research', evidenceCount: 3 }

function checkProgress(rows, visitedCount, completedCount) {
  const visits = filterVisits(rows, common.date, common.productId, common.source)
  const { visited, completed } = planProgress(plan, visits)
  assert.equal(visited.size, visitedCount)
  assert.equal(completed, completedCount)
  return summarize(visits)
}

test('同一微点先推广再调研只完成一站，删完两条记录才回退', () => {
  assert.equal(checkProgress([pitch], 1, 1).rate, 20)
  const both = [pitch, research]
  const total = checkProgress(both, 1, 1)
  assert.equal(total.rate, 20)
  assert.equal(total.reach, 10)
  assert.deepEqual(total.research, { visits: 1, reach: 10, evidenceCount: 3, unreported: 0 })

  for (const last of both) {
    const remaining = both.filter((v) => v.id === last.id)
    const one = checkProgress(remaining, 1, 1)
    assert.equal(one.pitchVisits, last === pitch ? 1 : 0)
    assert.equal(one.rate, last === pitch ? 20 : 0)
    assert.equal(one.research.evidenceCount, last === research ? 3 : 0)
    checkProgress(remaining.filter((v) => v.id !== last.id), 0, 0)
  }
})

test('旧调研按开场识别并完成站点，未记录的证据不从旧线索推算', () => {
  const legacy = {
    ...common,
    id: 'old',
    time: '08:00:00',
    opening: '市场调研 · 上一次呢？',
    trials: 2,
    leads: 1,
  }
  const only = checkProgress([legacy], 1, 1)
  assert.equal(only.pitchVisits, 0)
  assert.match(summaryLines(only).join(''), /需求证据 未记录/)
  const mixed = checkProgress([legacy, pitch, research], 1, 1)
  assert.equal(mixed.rate, 20)
  assert.deepEqual(mixed.research, { visits: 2, reach: 20, evidenceCount: 3, unreported: 1 })
})

test('同地不同微点和异地同名微点计入今日走访，跨日、产品、来源不完成计划', () => {
  const outside = [
    { ...research, id: 'a', spotName: '园区书店' },
    { ...research, id: 'b', placeId: 'campus' },
  ]
  const excluded = [
    { ...pitch, ...other, id: 'c', date: '2026-04-04' },
    { ...pitch, ...other, id: 'd', productId: 'study' },
    { ...pitch, ...other, id: 'e', source: 'amap' },
  ]
  const total = checkProgress([pitch, ...outside, ...excluded], 3, 1)
  assert.equal(total.pitchVisits, 1)
  assert.equal(total.research.evidenceCount, 6)
})
