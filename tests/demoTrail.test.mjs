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

test('密集重复打卡只合并显示，保留跨城序号、选点和所有原始行', async()=>{
  const {groupTrail}=await import('../src/demoTrail.ts')
  const original=Array.from({length:13},(_,i)=>({
    id:String(i),source:'demo',placeId:i===3||i===9?'b':i===1?'c':'a',city:i===1?'杭州':'上海'
  }))
  const before=structuredClone(original)
  const visible=demoTrail(original,'上海')
  const groups=groupTrail(visible)
  assert.equal(visible.length,12)
  assert.equal(groups.length,2)
  assert.equal(groups[0].label,'10次')
  assert.deepEqual(groups[0].entries.map(r=>r.order),[1,3,5,6,7,8,9,11,12,13])
  assert.equal(groups[1].label,'4 · 10')
  assert.equal(groups[1].entries.every(row=>row.visit.placeId==='b'),true)
  assert.deepEqual(original,before)
  assert.deepEqual(groupTrail([]),[])
})
