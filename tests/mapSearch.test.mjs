import { test } from 'node:test'
import assert from 'node:assert/strict'
import { explicitArea, areaConflict, searchOptions, needsChoice, serviceIssue } from '../src/mapSearch.ts'
import { cleanPois, distanceMeters, readPoint } from '../src/spatial.ts'

const here = { lng: 121, lat: 31 }
test('首查解析城市与行政区，直辖市空 city 和缺失地址均可用，其他地名不猜测所在城市', () => {
  assert.deepEqual(explicitArea('上海 徐汇 模速空间'), { city:'上海', district:'徐汇', name:'模速空间' })
  assert.deepEqual(explicitArea('深圳市南山区科技园'), { city:'深圳', district:'南山区', name:'科技园' })
  assert.equal(explicitArea('科技园'), undefined)
  assert.equal(explicitArea('上海'), undefined)
  const area = explicitArea('上海市徐汇区模速空间')
  const match = { name:'模速空间', cityname:[], pname:'上海市', adname:'徐汇区', address:[], location:here }
  const [opt] = searchOptions([match,match,{...match,location:undefined},{...match,name:[]}], area)
  assert.equal(opt.address,'')
  assert.equal(opt.city,'上海市')
  assert.equal(needsChoice([opt],area),false)
  assert.equal(needsChoice([{...opt, name:'相近园区'}],area),true)
  assert.equal(areaConflict(area,{city:'上海市',district:'浦东新区'}),true)
  assert.equal(areaConflict(area,{city:'',district:''}),false)
  assert.equal(needsChoice([],area),false)
  assert.match(serviceIssue('INVALID_USER_SCODE').message,/配/)
  assert.equal(serviceIssue({info:'any-url-or-secret'}), undefined)
})

test('同名不同分店按城市优先展示，保留候选和地址，必须由用户确认', () => {
  const list = searchOptions([
    { name:'园区', cityname:'深圳市', address:'测试地址甲', location:here },
    { name:'园区', cityname:'杭州市', address:'测试地址乙', location:{lng:120,lat:30} },
  ], undefined, '杭州')
  assert.equal(list.length,2)
  assert.equal(list[0].address,'测试地址乙')
  assert.ok(needsChoice(list))
})

test('相同 ID 去重，同名不同地址可辨识，缺失距离按直线估算并过滤圈外，保留真实零值', () => {
  const first = {id:'a',name:'同名咖啡',address:'测试地址甲',location:here, distance:0}
  const near = {lng:121.001,lat:31}
  const points=cleanPois([first,{...first,location:near},
    {id:'b',name:first.name,address:'测试地址乙',location:near},
    {name:'超范围',location:{lng:121.1,lat:31}},
    {name:[],location:near}
  ],500,here)
  assert.equal(points.length,2)
  assert.equal(points[0].distance,0)
  assert.match(points[0].name,/测试地址甲/)
  assert.match(points[1].name,/测试地址乙/)
  assert.equal(points[1].estimated,true)
  assert.ok(points[1].distance>92 && points[1].distance<98)
  assert.equal(distanceMeters(here,here),0)
  assert.equal(readPoint({getLat(){throw Error()}}),null)
})

test('路名不能限制全国搜索，未带城市时也核对唯一的异地结果和近似名称',()=>{
  for (const q of ['南京东路','北京路步行街','苏州河','上海银行']) assert.equal(explicitArea(q),undefined)
  const hit = { name:'某某广场', location:here, cityname:'杭州市' }
  const elsewhere = searchOptions([hit],undefined,'上海')
  assert.equal(elsewhere[0].conflict,true)
  assert.equal(needsChoice(elsewhere,undefined,'某某广场'),true)
  const local = searchOptions([hit],undefined,'杭州')
  assert.equal(needsChoice(local,undefined,'某某广场'),false)
  assert.equal(needsChoice(local,undefined,'某某大厦'),true)
})

test('仅一条包含园区名的附属门店或出入口也要核对，缩写不能替代场所名称', () => {
  const area=explicitArea('上海 徐汇 模速空间')
  for (const name of ['模速空间咖啡店','模速空间（测试园区）','模速空间-A座东门','西岸模速空间停车场','模速空间（便利店）']) {
    const items=searchOptions([{name,cityname:'上海市',adname:'徐汇区',location:here}],area)
    assert.equal(needsChoice(items,area),true,name)
  }
  const exact=searchOptions([{name:'上海模速空间',cityname:'上海市',adname:'徐汇区',location:here}],area)
  assert.equal(needsChoice(exact,area),false)
})

test('园区、社区、校区与市场名称不能当成行政区和城市，保留完整地标', () => {
  for (const name of ['某某科技园区 北门', '示例开发区 访客中心', '朝晖社区 会议站', '某校区 图书馆', '示例小区会客室']) {
    assert.deepEqual(explicitArea('上海 '+name), { city:'上海', district:'', name })
  }
  assert.equal(explicitArea('人才交流市场'), undefined)
  assert.deepEqual(explicitArea('深圳市民中心'), {city:'深圳',district:'',name:'市民中心'})
  assert.deepEqual(explicitArea('上海 徐汇区 某园区 北门'), {city:'上海',district:'徐汇区',name:'某园区 北门'})
})
