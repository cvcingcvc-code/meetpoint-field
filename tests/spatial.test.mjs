import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classify, readPoint, cleanPois, walkLink } from '../src/spatial.ts'

const point = { lng: 120.006, lat: 30.288 }
const hit = { name: '园区咖啡', location: point, type: '餐饮服务;咖啡厅', distance: '180' }

test('地图点击和 POI 坐标可来自高德 LngLat 或纯数字，拒绝越界和缺失值', () => {
  assert.deepEqual(readPoint(point), point)
  assert.deepEqual(readPoint({ getLng: () => point.lng, getLat: () => point.lat }), point)
  for (const invalid of [
    undefined,
    {},
    { ...point, lng: NaN },
    { ...point, lat: -91 },
    { ...point, lng: 180.01 },
    { ...point, lat: '30' },
  ]) {
    assert.equal(readPoint(invalid), null)
  }
})

test('周边检索对地点去重并过滤噪声、异常距离和无坐标结果', () => {
  const results = [
    hit,
    { ...hit, name: ' 园区咖啡  ' },
    { ...hit, name: '   ' },
    { ...hit, name: '图书馆停车场' },
    { ...hit, name: '超市', type: '地铁站' },
    { ...hit, name: '餐厅', location: undefined },
    { ...hit, name: '食堂', distance: '无' },
    { ...hit, name: '公司', distance: -20 },
    { ...hit, name: '会展中心', distance: 500 },
    { ...hit, name: '产业园', distance: '501' },
    { ...hit, name: '工作室', distance: 1001 },
  ]
  const near = cleanPois(results, 500)
  assert.deepEqual(
    near.map((poi) => poi.name),
    ['园区咖啡', '会展中心'],
  )
  assert.deepEqual(near[0], { ...point, name: '园区咖啡', type: hit.type, distance: 180 })
  assert.deepEqual(
    cleanPois(results, 1000).map((poi) => poi.name),
    ['园区咖啡', '会展中心', '产业园'],
  )
  assert.equal(cleanPois([{ ...hit, distance: '' }], 500)[0].distance, undefined)
})

test('场所按类型优先、名称兜底分类，同一地点只计入一类', () => {
  const stats = classify([
    hit,
    { name: '图书馆旁茶饮店', type: '咖啡' },
    { name: '创新中心', type: '公司企业' },
    { name: '大学实验室', type: '' },
    { name: '无分类', type: '' },
  ])
  assert.equal(stats[0].label, '咖啡茶饮')
  assert.deepEqual(Object.fromEntries(stats.map(({ label, count }) => [label, count])), {
    咖啡茶饮: 2,
    办公园区: 1,
    高校科研: 1,
    其他: 1,
  })
  assert.deepEqual(classify([]), [])
})

test('步行链接使用选点中心和真实候选坐标，编码名称，不为无坐标的演示点生成链接', () => {
  const target = { name: 'A&B #1?mode=car', type: '写字楼', lng: 120.004, lat: 30.289 }
  const url = new URL(walkLink(point, target))
  assert.equal(url.origin + url.pathname, 'https://uri.amap.com/navigation')
  assert.equal(url.searchParams.get('from'), '120.006,30.288,选点中心')
  assert.equal(url.searchParams.get('to'), '120.004,30.289,' + target.name)
  assert.deepEqual(url.searchParams.getAll('mode'), ['walk'])
  assert.equal(walkLink(point, { name: '示例点', type: '产业园' }), '')
})

test('返回的近距离不能掩盖圈外坐标，同名消歧也不能覆盖已有场所', () => {
  const shifted = m => ({ lng: point.lng, lat: point.lat + m / 111195 })
  const a = { ...hit, name: '测试会客点', address: '甲楼' }
  const b = { ...a, address: '乙楼', location: shifted(90) }
  const c = { ...a, name: '测试会客点（甲楼）', location: shifted(180) }
  const remote = { ...hit, name: '远点', distance: 30, location: shifted(1200) }
  const result = cleanPois([a,b,c,remote], 500, point)
  assert.equal(result.length, 3)
  assert.equal(new Set(result.map(p => p.name)).size, 3)
  assert.ok(result.some(p => p.name === c.name && p.lat === c.location.lat))
  assert.deepEqual(cleanPois([remote], 1000, point), [])
  assert.equal(cleanPois([{ ...remote, location: shifted(450) }], 500, point).length, 1)
})

test('高德多级类型优先于店名，学校、园区楼宇和茶饮保持一致分类', () => {
  const labels = [
    ['园区一号', '科教文化服务;学校;高等院校', '高校科研'],
    ['某大学西楼', '商务住宅;楼宇;商务写字楼', '办公园区'],
    ['某大学咖啡', '餐饮服务;咖啡厅;咖啡厅', '咖啡茶饮'],
    ['会展中心店', '购物服务;商场;购物中心', '商场购物'],
    ['某小区店', '餐饮服务;冷饮店;冷饮店', '餐饮'],
  ]
  for (const [name,type,label] of labels)
    assert.equal(classify([{ name,type }])[0].label, label)
  assert.deepEqual(cleanPois([{ ...hit, name: '公厕' }],500,point), [])
})

test('步行导航的出发地和目的地都必须是有效坐标', () => {
  const target = { ...point, name: '示意点', type: '办公' }
  assert.equal(walkLink({lng:181,lat:1}, target), '')
  assert.equal(walkLink({lng:NaN,lat:0}, target), '')
})
