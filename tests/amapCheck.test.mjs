import assert from 'node:assert/strict'
import { test } from 'node:test'
import { browser } from './amapBrowser.mjs'
import { mapCheck, connectionErrors } from '../src/amapCheck.ts'
import { serviceIssue } from '../src/mapSearch.ts'

test('脚本未获取、脚本未初始化、插件超时和连接失败分别诊断', () => {
  for (const stage of ['script', 'timeout', 'sdk', 'plugins']) {
    const { host, load, tick, timers, scripts, fallback } = browser()
    load()
    tick(0)
    const script = scripts[0]
    if (stage === 'script') script.onerror(new Error('raw private details'))
    if (stage === 'sdk') script.onload()
    if (stage === 'plugins') {
      host.AMap = { plugin() {} }
      host[new URL(script.src).searchParams.get('callback')]()
      script.onload()
    }
    tick(12000)
    assert.deepEqual(fallback, [connectionErrors[stage]])
    assert.equal(script.onload, null)
    assert.equal(script.onerror, null)
    assert.equal(timers.size, 0)
    assert.equal(host._AMapSecurityConfig, undefined)
  }
})

test('高德检测只复制预设原因，不转发原始响应或地点数据', () => {
  const place = { name:'private', address:'private', warning:'private', source:'amap', rawPois:[{name:'private'}], radius:500 }
  for (const reason of ['private', 'UNKNOWN https://private', 'constructor', 'INVALID_USER_KEY private']) {
    assert.equal(serviceIssue(reason), undefined)
    assert.doesNotMatch(mapCheck('failed', 'loading', place, reason), /private|constructor/)
  }
  for (const info of ['INVALID_USER_DOMAIN', {infocode:'10006'}, {info:'invalid_user_domain'},10006]) {
    assert.match(mapCheck('failed', 'loading', place, serviceIssue(info).message), /白名单/)
  }
  assert.equal(mapCheck('demo','loading',place,''), '')
  assert.doesNotMatch(mapCheck('ready','complete',place,''), /private/)
  assert.match(mapCheck('ready','delayed',place,''), /区划待核对.*1 个可用样本.*底图未就绪/)
  assert.match(mapCheck('ready','complete',{...place,districtVerified:true,nearbyFailed:true},''), /已核对区划.*扩圈失败.*目视/)
  assert.match(mapCheck('ready','loading',{...place,rawPois:[],nearbyFailed:true},''), /周边查询失败/)
  assert.match(mapCheck('ready','complete',{...place,rawPois:[],radius:1000},''), /1 公里内 0 个/)
})
