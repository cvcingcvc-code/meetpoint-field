import assert from 'node:assert/strict'
import { test } from 'node:test'
import { promptsFor } from '../src/qianyu.ts'

const product = {
  name: 'FlowPilot',
  audience: '销售负责人',
  pain: '容易漏跟进',
  hook: '生成待办清单',
}
const place = {
  city: '杭州',
  name: '梦想小镇',
  source: 'demo',
  radius: 500,
  lng: 120.001,
  lat: 30.28,
  rawPois: [{ name: '合成咖啡店' }],
  poIs: [{ label: '虚构标签' }],
  address: '内部地址',
}

test('单点三轮提示词只复制地标和产品资料，不带坐标或演示场所', () => {
  const rounds = promptsFor(product, place)
  assert.equal(rounds.length, 3)
  const [start, check, plan] = rounds
  assert.match(start, /杭州 梦想小镇/)
  assert.match(start, /半径 500 米/)
  assert.match(start, /业务分析/)
  assert.match(start, /可在千舆工作台预览的 HTML 报告/)
  assert.match(start, /地图/)
  assert.doesNotMatch(rounds.join(''), /120\.001|30\.28|合成咖啡店|虚构标签|内部地址|两地/)
  assert.match(check, /复用首轮/)
  assert.match(check, /许可/)
  for (const field of Object.values(product)) assert.ok(plan.includes(field))
  assert.match(plan, /手动回填/)
  assert.match(plan, /日报空表/)
  assert.match(plan, /未走访的结果全部留空/)
})

test('两地对比采用当前选点的统一半径，避免重复同名地标', () => {
  const campus = { ...place, name: '浙江大学紫金港校区', radius: 1000, source: 'amap' }
  const [start, check, plan] = promptsFor(product, campus, place)
  assert.match(start, /浙江大学紫金港校区.*梦想小镇/)
  assert.match(start, /半径 1000 米/)
  assert.doesNotMatch(start, /500 米/)
  assert.match(check, /比较两地/)
  assert.match(plan, /两地可对照/)
  assert.doesNotMatch(promptsFor(product, place, { ...place }).join(''), /两地/)
})
