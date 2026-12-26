import assert from 'node:assert/strict'
import test from 'node:test'
import { places, products } from '../src/data.ts'
import { buildStrategy, rankProducts } from '../src/strategy.ts'

const hub = places.find((p) => p.id === 'sh-mosu')
const expo = places.find((p) => p.id === 'sh-expo')

test('模速空间和张江科学城沿用作战卡分数、依据、验证问题和体验动作，不改变原始产品或样本', () => {
  const before = structuredClone({ places, products })
  for (const [place, scores] of [[hub, [95, 75, 55]], [places.find((p) => p.id === 'sh-tech'), [90, 70, 50]]]) {
    const rows = rankProducts(place, products)
    assert.deepEqual(rows.map(({ product }) => product.id), ['flowpilot', 'voicebox', 'studybuddy'])
    assert.deepEqual(rows.map(({ card }) => card.score), scores)
    assert.deepEqual(rows.map(({ rank }) => rank), [1, 2, 3])
    assert.equal(rows.some(({ tied }) => tied), false)
    for (const { product, card } of rows) {
      assert.deepEqual(card, buildStrategy(place, product))
      assert.ok(card.opening.includes(card.question))
      assert.match(card.demo, /请对方|试做/)
    }
  }
  assert.match(rankProducts(hub, products)[0].card.evidence, /办公 5 处 · 客群匹配 55 \+ 场景样本 25 \+ 候选点 15/)
  assert.deepEqual({ places, products }, before)
})

test('展览馆并列第一，保持原顺序；用户自建产品也参加比较', () => {
  const rows = rankProducts(expo, products)
  assert.deepEqual(rows.map(({ card, rank, tied }) => [card.score, rank, tied]),
    [[85, 1, true], [85, 1, true], [45, 3, false]])
  assert.deepEqual(rows.map(({ product }) => product.name), ['FlowPilot', 'VoiceBox AI', 'StudyBuddy'])
  const custom = { ...products[0], id: 'custom-42', audience: '采购', hook: '手动核对采购单' }
  const [first, second] = rankProducts(hub, [custom, ...products])
  assert.equal(first.product, custom)
  assert.match(first.card.demo, /手动核对采购单/)
  assert.equal(second.rank, first.rank)
  assert.equal(first.tied, true)
})

test('真实选点样本为空时不补演示地点，所有产品都提示需要核实', () => {
  const rows = rankProducts({ ...hub, source: 'amap', rawPois: [], poIs: [] }, products)
  for (const { card } of rows) {
    assert.equal(card.score, 0)
    assert.deepEqual(card.micro, [])
    assert.match(card.evidence, /缺少/)
    assert.match(card.people, /先核实/)
  }
})
