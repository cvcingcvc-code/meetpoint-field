import { test } from 'node:test'
import assert from 'node:assert/strict'
import { featuredPlace, places, products, searchDemo } from '../src/data.ts'
import { recommendPlaces } from '../src/recommend.ts'
import { explainPlace } from '../src/strategy.ts'

const [flow, study, voice] = products

test('上海推荐随客群更新，区域筛选不污染当前选择和原始样本', () => {
  const original = structuredClone(places)
  const first = recommendPlaces(featuredPlace, places, flow)
  assert.deepEqual(first.rows.map(({place})=>place.id), ['sh-mosu','sh-tech','sh-expo'])
  assert.deepEqual(first.rows.map(({card})=>card.score), [91,85,79])
  assert.match(first.best.facts.reason, /5 处办公.*销售负责人/)
  const pudong = recommendPlaces(featuredPlace, places, flow,'浦东新区')
  assert.deepEqual(pudong.rows.map(({place})=>place.id),['sh-tech','sh-expo'])
  const content = recommendPlaces(featuredPlace, places, voice)
  assert.equal(content.best.place.id,'sh-expo')
  assert.equal(content.rows.find(r=>r.place.id==='sh-mosu').facts.direct,false)
  assert.equal(recommendPlaces(featuredPlace, places, flow, '海淀区').scope,'')
  assert.deepEqual(places,original)
})

test('杭州、北京和新增演示场景能按档案和目标客群给出不同的优先地点', () => {
  const first = (name, product) => recommendPlaces(searchDemo(name)[0],places,product).best.place
  assert.equal(first('杭州',flow).id,'hz-tech')
  assert.equal(first('杭州',study).id,'hz-school')
  assert.equal(first('杭州',voice).id,'hz-retail')
  assert.equal(first('北京',study).id,'bj-school')
  assert.equal(first('北京市', { ...flow, id:'custom-test', audience:'软件工程师和创业团队' }).id,'bj-office')
  assert.equal(first('广州',voice).id,'gz-retail')
  assert.equal(first('深圳',flow).id,'sz-office')
  assert.equal(searchDemo('深圳市南山区深圳湾科技生态园')[0].source,'demo')
  for (const place of places) {
    assert.equal(place.source,'demo')
    assert.ok(place.rawPois.every(p=>p.lng==null&&p.lat==null))
  }
})

test('只比较同城同来源已查地点，去重后保留最新样本，无足够证据不硬推', () => {
  // 与 SDK 真实构造的已核验样本保持一致。缺少核验状态另测为不参与排名。
  const selected={...featuredPlace,source:'amap',id:'a',city:'上海市',districtVerified:true}
  const old={...selected,rawPois:[],poIs:[]}
  const options=[featuredPlace,old,{...selected,id:'b',city:'上海',radius:1000},{...selected,id:'c',city:'北京'}]
  const result=recommendPlaces(selected,options,flow)
  assert.equal(result.rows.length,2)
  assert.equal(result.tied,false)
  assert.equal(result.rows[1].excluded,'半径不同')
  assert.equal(result.compared,1)
  assert.ok(recommendPlaces(selected,[{...selected,id:'b'}],flow).tied)
  assert.ok(result.mixedRadius)
  assert.equal(result.rows[0].place,selected)
  assert.equal(recommendPlaces(old,[featuredPlace],flow).best,undefined)
  assert.equal(explainPlace(old,flow).supported,false)
  const unknown={...selected,city:'未知城市'}
  assert.equal(recommendPlaces(unknown,[{...unknown,id:'d'}],flow).rows.length,1)
  assert.ok(recommendPlaces(featuredPlace,places).rows.every(r=>r.card.score===0&&!r.facts.direct))
})

test('高德同名选点在推荐和对比中显示实际入口地址，地址仍相同时保留精确坐标', () => {
  const here = {...featuredPlace,id:'a',source:'amap',districtVerified:true,searchAddress:'测试地址甲',
    name:'模拟会面点', lng:121,lat:31 }
  const there = {...here,id:'b',searchAddress:'测试地址乙',lng:121.000001}
  const byAddress=recommendPlaces(here,[there],flow)
  assert.deepEqual(byAddress.rows.map(r=>r.disambiguation).sort(),['测试地址乙','测试地址甲'].sort())
  const byPoint=recommendPlaces(here,[{...there,searchAddress:'测试地址甲'}],flow)
  assert.deepEqual(byPoint.rows.map(r=>r.disambiguation).sort(),['121, 31','121.000001, 31'].sort())
  assert.equal(byPoint.tied,true)
  assert.equal(recommendPlaces(here,[here],flow).rows[0].disambiguation,'')
  assert.equal(here.name,'模拟会面点')
})
