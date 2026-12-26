import { test } from 'node:test'
import assert from 'node:assert/strict'
import { browser, config } from './amapBrowser.mjs'

test('空配置静默演示，缺任一项或非 HTTP(S) 页面提示回退，均不创建脚本或设置安全配置', () => {
  for (const [amapKey, securityJsCode, protocol, expected] of [
    [undefined, undefined, 'https:', null],
    ['', '', 'https:', null],
    [' ', '\t', 'file:', null],
    [config.amapKey, undefined, 'http:', /不完整/],
    [config.amapKey, ' ', 'https:', /不完整/],
    ['', config.securityJsCode, 'http:', /不完整/],
    [config.amapKey, config.amapKey.trim(), 'https:', /不能填同一个值/],
    [config.amapKey, config.securityJsCode, 'file:', /HTTP/],
  ]) {
    const { host, load, ready, fallback, timers } = browser(protocol)
    host.document.createElement = () => assert.fail('演示模式不应创建脚本')
    assert.equal(load({ amapKey, securityJsCode }), undefined)
    assert.deepEqual(ready, [])
    assert.equal(fallback.length, 1)
    if (expected) {
      assert.match(fallback[0], expected)
      assert.doesNotMatch(fallback[0], /mock/)
    } else assert.equal(fallback[0], undefined)
    assert.equal(timers.size, 0)
    assert.equal('_AMapSecurityConfig' in host, false)
    assert.equal(Object.keys(host).some((name) => name.startsWith('meetpointMapReady')), false)
  }
})

test('成对配置等待两个插件就绪，安全密钥不进入脚本地址，卸载清理全局配置', () => {
  const { host, scripts, tick, load, ready, fallback, timers } = browser('http:')
  const dispose = load()
  tick(0)
  assert.equal(scripts.length, 1)
  const [script] = scripts
  const url = new URL(script.src)
  assert.equal(url.origin + url.pathname, 'https://webapi.amap.com/maps')
  assert.equal(url.searchParams.get('v'), '2.0')
  assert.equal(url.searchParams.get('key'), config.amapKey.trim())
  assert.deepEqual([...url.searchParams.keys()].sort(), ['callback', 'key', 'v'])
  assert.equal(host._AMapSecurityConfig.securityJsCode, config.securityJsCode.trim())
  const callback = url.searchParams.get('callback')
  let complete
  host.AMap = {
    Geocoder: class {},
    PlaceSearch: class {},
    plugin(names, done) {
      assert.deepEqual(names, ['AMap.Geocoder', 'AMap.PlaceSearch'])
      complete = done
    },
  }
  host[callback]()
  assert.deepEqual(ready, [])
  complete()
  complete()
  assert.deepEqual(ready, [host.AMap])
  assert.deepEqual(fallback, [])
  assert.equal(script.removed, true)
  assert.equal(callback in host, false)
  assert.equal(timers.size, 0)
  assert.ok(host._AMapSecurityConfig)
  dispose()
  assert.equal('_AMapSecurityConfig' in host, false)
})

test('脚本错误、SDK 或插件缺失、插件超时只回退一次，迟到的回调不能恢复旧连接', () => {
  for (const cause of ['script', 'missing', 'plugin', 'timeout']) {
    const { host, scripts, tick, load, ready, fallback, timers } = browser()
    const dispose = load()
    tick(0)
    const [script] = scripts
    const callback = new URL(script.src).searchParams.get('callback')
    const onLoad = host[callback]
    const onError = script.onerror
    let complete
    if (cause === 'script') onError()
    if (cause === 'missing') onLoad()
    if (cause === 'plugin' || cause === 'timeout') {
      host.AMap = {
        Geocoder: class {},
        PlaceSearch: cause === 'plugin' ? undefined : class {},
        plugin(_, done) {
          complete = done
        },
      }
      onLoad()
      if (cause === 'timeout') tick(12000)
      complete()
    }
    assert.equal(fallback.length, 1)
    onLoad()
    onError()
    assert.deepEqual(ready, [])
    assert.equal(fallback.length, 1)
    assert.match(fallback[0], /演示/)
    assert.doesNotMatch(fallback[0], /mock/)
    assert.equal(script.removed, true)
    assert.equal(callback in host, false)
    assert.equal('_AMapSecurityConfig' in host, false)
    assert.equal(timers.size, 0)
    dispose()
  }
})

test('重复挂载或加载中清除配置会取消旧任务，不误删新配置', () => {
  const { host, scripts, tick, load, ready, fallback, timers } = browser()
  const unmount = load()
  unmount()
  tick(0)
  assert.equal(scripts.length, 0)
  const dispose = load()
  tick(0)
  const [script] = scripts
  const callback = new URL(script.src).searchParams.get('callback')
  const onLoad = host[callback]
  const replacement = { securityJsCode: 'different mock code' }
  host._AMapSecurityConfig = replacement
  dispose()
  onLoad()
  assert.equal(script.removed, true)
  assert.equal(callback in host, false)
  assert.equal(host._AMapSecurityConfig, replacement)
  assert.equal(timers.size, 0)
  assert.deepEqual(ready, [])
  assert.deepEqual(fallback, [])
})

test('创建或插入脚本同步抛错时正常回退，不残留回调、计时器或安全配置', () => {
  for (const stage of ['create', 'append']) {
    const { host, tick, timers, load, ready, fallback } = browser()
    const deny = () => { throw new Error('模拟页面阻止脚本') }
    if (stage === 'create') host.document.createElement = deny
    else host.document.head.appendChild = deny
    const dispose = load()
    tick(0)
    assert.deepEqual(ready, [])
    assert.equal(fallback.length, 1)
    assert.match(fallback[0], /加载失败/)
    assert.equal(timers.size, 0)
    assert.equal('_AMapSecurityConfig' in host, false)
    assert.equal(Object.keys(host).some((name) => name.startsWith('meetpointMapReady')), false)
    dispose?.()
  }
})

test('SDK 触发两次就绪回调时只请求一轮插件，插件未完成前不会创建第二个连接', () => {
  const { host, load, tick, scripts, ready, fallback, timers } = browser()
  const dispose = load()
  tick(0)
  const start = host[new URL(scripts[0].src).searchParams.get('callback')]
  const pending = []
  host.AMap = { Geocoder: class {}, PlaceSearch: class {}, plugin(_,done){ pending.push(done) } }
  start()
  start()
  assert.equal(pending.length,1)
  pending[0]()
  start()
  pending[0]()
  assert.deepEqual(ready,[host.AMap])
  assert.deepEqual(fallback,[])
  assert.equal(timers.size,0)
  dispose()
})
