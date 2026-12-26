import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoTrail } from '../src/demoTrail.ts'

test('切换城市保留全天打卡序号，同站多次打卡与 3D 标签一致', () => {
  const first = { id: '1', source: 'demo', placeId: 'hz', city: '杭州', purpose: 'pitch' }
  const second = { id: '2', source: 'demo', placeId: 'sh', city: '上海', purpose: 'pitch' }
  const third = { ...first, id: '3', purpose: 'research' }
  const trail = [first, second, third]
  assert.deepEqual(demoTrail(trail, '杭州'), [
    { visit: first, order: 1 },
    { visit: third, order: 3 },
  ])
  assert.deepEqual(demoTrail(trail, '上海'), [{ visit: second, order: 2 }])
  assert.deepEqual(demoTrail(trail, '北京'), [])
})

test('未打开足迹或仅有高德记录时不绘制演示路线', () => {
  assert.deepEqual(demoTrail(null, '杭州'), [])
  assert.deepEqual(demoTrail([{ source: 'amap', city: '杭州' }], '杭州'), [])
})
