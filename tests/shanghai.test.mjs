import assert from 'node:assert/strict'
import test from 'node:test'
import { places, products } from '../src/data.ts'
import { buildStrategy, interview } from '../src/strategy.ts'

const shanghai = places.filter((place) => place.city === '上海')
const hub = shanghai[0]
const flow = products.find((product) => product.id === 'flowpilot')

test('上海首站为模速空间，沙盘地点与真实导航隔离，原有地点仍可选择', () => {
  assert.equal(hub.name, '模速空间')
  assert.equal(hub.district, '徐汇区')
  assert.equal(hub.source, 'demo')
  assert.ok(hub.rawPois.every((poi) => poi.lng == null && poi.lat == null))
  assert.ok(shanghai.length <= 4)
  assert.equal(new Set(shanghai.map((p) => p.x + ',' + p.y)).size, shanghai.length)
  assert.equal(buildStrategy(shanghai.find((p) => p.id === 'sh-tech'), flow).score, 85)
  assert.equal(buildStrategy(shanghai.find((p) => p.id === 'sh-expo'), flow).score, 79)
})

test('创业团队三类会面目标与调研问题各不相同，推广和调研共享许可边界', () => {
  for (const [id, role, demo, subject] of [
    ['flowpilot', /试用跟进/, /负责人、期限/, /演示完产品/],
    ['studybuddy', /培训同事/, /学习卡/, /新人学用/],
    ['voicebox', /内容同事/, /开场音频/, /介绍视频/],
  ]) {
    const product = products.find((item) => item.id === id)
    const pitch = buildStrategy(hub, product)
    const research = interview(hub, product, pitch)
    assert.match(pitch.people, role)
    assert.match(pitch.demo, demo)
    assert.match(pitch.opening, /30 秒/)
    assert.match(research.opening, /最近一次/)
    assert.match(research.opening, subject)
    assert.doesNotMatch(research.opening, /30 秒|试一试/)
    assert.equal(research.score, pitch.score)
    assert.match(pitch.risk, /场地许可.*本人同意.*场外公共区域/)
    assert.equal(research.risk, pitch.risk)
  }
})

test('真实模速空间仅调整会面建议，不补演示点、不改评分，缺少样本时保留空状态', () => {
  const real = {
    ...hub,
    id: 'real',
    name: '上海模速空间',
    city: '上海市',
    source: 'amap',
    poIs: [{ label: '办公园区', count: 1 }],
    rawPois: [{ name: '测试商务楼', type: '办公', lng: 121.45, lat: 31.17, distance: 203 }],
  }
  const pitch = buildStrategy(real, flow)
  const other = buildStrategy({ ...real, name: '另一处办公园区' }, flow)
  assert.equal(pitch.score, other.score)
  assert.equal(pitch.micro.length, 1)
  assert.equal(pitch.micro[0].name, real.rawPois[0].name)
  assert.equal(pitch.micro[0].lng, real.rawPois[0].lng)
  assert.match(pitch.people, /试用跟进/)
  assert.doesNotMatch(other.people, /试用跟进/)
  const empty = buildStrategy({ ...real, rawPois: [], poIs: [] }, flow)
  assert.equal(empty.score, 0)
  assert.deepEqual(empty.micro, [])
  assert.match(empty.people, /线索不足/)
})

test('同名周边的咖啡店、路口和停车场不套用模速空间创业团队的场景',()=>{
  for (const name of ['模速空间咖啡店','模速空间-A座东门','西岸模速空间停车场','模速空间（便利店）']) {
    const place={...hub,name,source:'amap',districtVerified:true,type:'测试办公楼'}
    const pitch=buildStrategy(place,flow)
    assert.doesNotMatch(pitch.people,/试用跟进的 AI 创业团队/)
    assert.doesNotMatch(interview(place,flow,pitch).question,/路演上演示/)
  }
})
