import test from 'node:test'
import assert from 'node:assert/strict'
import { products } from '../src/data.ts'
import { readArchive } from '../src/localData.ts'
import { reviewForVisit, buildReport, summarize } from '../src/visits.ts'
import { summarizeWeek, buildWeeklyReport } from '../src/weekly.ts'

const v = {
  id: 'a', time: '13:45:00', date: '2026-12-26', productId: 'flowpilot', productName:'FlowPilot',
  areaName:'模速空间', spotName:'测试点', city:'上海', district:'徐汇区', placeId:'sh-mosu', source:'demo',
  x:0, y:0, lng:0, lat:0, opening:'', feedback:'新发现', note:'观察到一次交接', next:'', purpose:'conversation', goal:'了解行业',
}

test('正常旧版打卡、调研和见闻均保留，异常条目不参与统计且阻止原键被重写',()=>{
  const legacy = {...v, id: 'old', purpose:undefined, date:undefined, reach:1, trials:0, leads:0}
  const study = {...v, id:'study', purpose:'research', reach:2, evidenceCount:0}
  const read = rows => readArchive('field.visits',[],()=>JSON.stringify(rows))
  const rows = [legacy,study,v]
  assert.deepEqual(read(rows).value,JSON.parse(JSON.stringify(rows)))
  assert.equal(read(rows).protected,false)
  for(const bad of [null,[],{},v,{...v,id:'x',note:{}},{...v,id:'y',time:3},{...study,id:'z',reach:NaN}]) {
    const data=read([bad===v?v:legacy,study,v,bad===v?legacy:bad])
    assert.equal(data.protected,true)
    assert.equal(data.value.length,3)
    assert.doesNotThrow(()=>summarize(data.value))
  }
})

test('异常产品、笔记、计划及禁用存储时保护原键，完整部分仍可读',()=>{
  const read=(key,data)=>readArchive(key,{},()=>JSON.stringify(data))
  const custom={...products[0],id:'custom-1'}
  const profile=read('field.products',{active:'custom-1',custom:[custom,null,{}]})
  assert.ok(profile.protected)
  assert.deepEqual(profile.value.custom,[custom])
  assert.deepEqual(read('field.notes',{a:'保留',b:[]}).value,{a:'保留'})
  assert.ok(read('field.plans',{a:{stops:[null]}}).protected)
  assert.equal(read('field.plans',{a:{stops:[]}}).protected,false)
  assert.ok(read('field.demo',{}).protected)
  assert.ok(readArchive('field.visits',[],()=>{throw new Error()}).protected)
  assert.ok(readArchive('field.visits',[],()=>'{').protected)
})

test('本地复盘不从原声猜测意向、场次或联系人，拒绝和忙碌不变成联系任务',()=>{
  for (const feedback of ['明确拒绝','当下没空']) {
    const row={...v, feedback, next:'联系方式未确认', note:'同意注册三人'}
    const review=reviewForVisit(row)
    assert.doesNotMatch(JSON.stringify(review), /同意注册|联系方式未确认/)
    assert.match(review.action,/不再跟进|不再联系/)
    assert.match(buildReport([row]),/不安排联系/)
    const week=summarizeWeek([row],v.date,v.productId,v.source)
    assert.equal(week.regions[0].action,undefined)
    assert.doesNotMatch(buildWeeklyReport(week),/联系方式未确认|线索率/)
    assert.equal(week.leads,0)
  }
})

test('见闻目的、体验自报和反馈标签决定复盘方向，原记录保持不变',()=>{
  const validate={...v,goal:'验证产品',tried:true}
  assert.match(reviewForVisit(v).action,/职责不同/)
  assert.match(reviewForVisit(validate).finding,/自愿体验/)
  assert.match(reviewForVisit({...v,goal:'探讨合作'}).action,/小任务/)
  assert.match(reviewForVisit({...validate,feedback:'反例'}).action,/反例成立的条件/)
  assert.match(reviewForVisit({...v,feedback:'场地受限'}).action,/场地许可/)
  assert.match(buildReport([validate]),/复盘（本地推断）/)
  assert.equal(validate.next,'')
})
