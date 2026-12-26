import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { browser, config } from './amapBrowser.mjs'
import { loadAmap } from '../src/amapLoader.ts'
import { connectAmap, mapAvailability, position } from '../src/amapSession.ts'
import {
  candidateIndex, captureRecording, createPlaceQuery, planDestination, restoreSelection, visitDestination,
} from '../src/location.ts'
import { makeStop, planProgress } from '../src/planning.ts'
import * as spatial from '../src/spatial.ts'
import { buildStrategy } from '../src/strategy.ts'
import { buildReport, markerStatus, summarize, visitResult } from '../src/visits.ts'

const product = { id: 'flowpilot', audience: '销售负责人' }
const center = { lng: 120.01, lat: 30.28 }
const address = {
  regeocode: { formattedAddress: '演示园区', addressComponent: { city: '杭州', district: '余杭区' } },
}
const hits = ['园区东楼', '园区西楼', '园区南楼', '园区北楼', '园区中楼'].map((name, i) => ({
  name, type: '写字楼', distance: 50 + i * 10, location: { lng: 120.011 + i * 0.001, lat: 30.281 },
}))

// 真实加载器、查询与 POI 清洗。只替换浏览器、时钟和 SDK，按需释放回调。
function fixture() {
  const { host, scripts, tick, timers } = browser()
  const mount = { cleared: false, replaceChildren() { this.cleared = true } }
  const maps = [], geo = [], nearby = [], searches = [], notices = []
  const state = { place: { source: 'demo' }, status: 'demo', busy: false, live: null }
  host.AMap = {
    plugin(_, done) { done() },
    Map: class {
      constructor(_, options) { this.options = options; this.destroys = 0; maps.push(this) }
      on(_, click) { this.click = click }
      destroy() { this.destroys++ }
      setPitch() {}
    },
    Geocoder: class {
      getAddress(_, done) { geo.push(done) }
    },
    PlaceSearch: class {
      search(_, done) { searches.push(done) }
      searchNearBy(_, point, radius, done) { nearby.push({ point, radius, done }) }
    },
  }
  const events = {
    onBusy(value) { state.busy = value },
    onStatus(status) { state.status = status },
    onSession(live) { state.live = live },
    onInitial(place) { state.place = place },
    onPlace(place) {
      state.place = place
      state.dialog = null
      state.daily = false
    },
    onNotice(message) { notices.push(message) },
  }
  const queries = createPlaceQuery(events.onBusy)
  function start(input = config) {
    return connectAmap(input, mount, { loadAmap, spatial, queries }, events, host)
  }
  function load() {
    tick(0)
    const script = scripts.at(-1)
    const callback = new URL(script.src).searchParams.get('callback')
    host[callback]()
  }
  function respond(i, pois = hits) {
    geo[i]('complete', address)
    nearby[i].done('complete', { poiList: { pois } })
  }
  async function ready() {
    const stop = start()
    load()
    assert.equal(state.status, 'loading')
    assert.equal(state.busy, true)
    assert.equal(state.live, null)
    assert.equal(maps[0].click, undefined)
    respond(0)
    await setImmediate()
    assert.equal(state.status, 'ready')
    assert.equal(state.busy, false)
    return stop
  }
  return { host, mount, tick, timers, maps, geo, nearby, searches, state, notices, start, load, respond, ready, queries }
}

test('首查延迟时仅刷新地图，不触发主动选点的关闭弹窗或退出日报逻辑', async () => {
  const { start, load, respond, state } = fixture()
  const dispose = start()
  load()
  const draft = { productName: '尚未保存的档案' }
  state.dialog = draft
  state.daily = true
  respond(0)
  await setImmediate()
  assert.equal(state.status, 'ready')
  assert.equal(state.place.source, 'amap')
  assert.equal(state.dialog, draft)
  assert.equal(state.daily, true)
  state.dialog = null
  const click = state.live.query(center)
  respond(1)
  await click
  assert.equal(state.daily, false)
  dispose()
})

test('加载和首查期间限制目标、计划、提词和打卡，恢复演示或首查就绪后可编辑', async () => {
  const { start, load, respond, state } = fixture()
  const actions = () => mapAvailability(state.status, state.busy, state.place.source)
  const unlocked = { connecting: false, disabled: false }
  const locked = { connecting: true, disabled: true }
  assert.deepEqual(actions(), unlocked)
  const dispose = start()
  assert.deepEqual(actions(), locked)
  load()
  assert.deepEqual(actions(), locked)
  respond(0)
  await setImmediate()
  assert.deepEqual(actions(), unlocked)
  assert.deepEqual(mapAvailability('ready', false, 'demo'), locked)
  assert.deepEqual(mapAvailability('failed', false, 'demo'), unlocked)
  const pending = state.live.query(center)
  assert.deepEqual(actions(), { connecting: false, disabled: true })
  dispose()
  await pending
})

test('预览区域日报前取消定位，迟到的足迹不能关闭日报、改选点或改用途', async () => {
  const { ready, state, queries, respond, notices } = fixture()
  const dispose = await ready()
  const original = state.place
  const visit = {
    source: 'amap', placeId: 'amap-120.01-30.28', areaName: '园区', spotName: hits[1].name,
    spotKind: 'candidate', ...hits[1].location, city: '杭州', district: '余杭区', purpose: 'research',
    productName: '示例', date: '2026-12-26', time: '10:00', reach: 1, evidenceCount: 2,
    opening: '', feedback: '', note: '', next: '',
  }
  state.daily = true
  state.purpose = 'pitch'
  const target = visitDestination(visit, visitResult(visit).purpose)
  const locating = state.live.query(target.center, (next) => {
    const result = restoreSelection(target, next, buildStrategy(next, product).micro)
    if (result) {
      state.place = result.place
      state.purpose = result.purpose
      state.daily = false
    }
  })
  assert.equal(state.busy, true)
  queries.cancel()
  const preview = buildReport([visit])
  respond(1)
  await locating
  assert.match(preview, /园区西楼/)
  assert.equal(state.daily, true)
  assert.equal(state.purpose, 'pitch')
  assert.equal(state.place, original)
  assert.equal(state.busy, false)
  assert.deepEqual(notices, [])
  dispose()
})

test('搜索无候选的中心打卡，回定位时逆地理名称变了仍恢复中心和用途', async () => {
  const { ready, state, searches, nearby, geo } = fixture()
  const dispose = await ready()
  async function emptySurroundings() {
    await setImmediate()
    geo.at(-1)('complete', { regeocode: { ...address.regeocode, formattedAddress: 'B 园区' } })
    assert.equal(nearby.at(-1).radius, 500)
    nearby.at(-1).done('no_data')
    await setImmediate()
    assert.equal(nearby.at(-1).radius, 1000)
    nearby.at(-1).done('no_data')
  }
  const search = state.live.query('A 写字楼')
  searches[0]('complete', { poiList: { pois: [{ name: 'A 写字楼', location: center }] } })
  await emptySurroundings()
  await search
  const place = state.place
  assert.equal(place.name, 'A 写字楼')
  const card = buildStrategy(place, product)
  assert.equal(card.micro.length, 0)
  const snap = captureRecording(place, product.id, card, '', 'research')
  const visit = {
    ...center, source: place.source, placeId: place.id, areaName: place.name,
    spotName: snap.point.name, spotKind: snap.spotKind, purpose: snap.purpose,
  }
  const target = visitDestination(visit, visit.purpose)
  let selection
  const restore = state.live.query(target.center, (next) => {
    assert.equal(next.name, 'B 园区')
    selection = restoreSelection(target, next, buildStrategy(next, product).micro)
  })
  await emptySurroundings()
  await restore
  assert.ok(selection)
  assert.equal(selection.purpose, 'research')
  assert.equal(selection.place.id, place.id)
  assert.equal(snap.spotKind, 'center')
  assert.equal(candidateIndex(hits, selection.spotName), -1)
  dispose()
})

test('计划与足迹都按中心找回第二候选点，轨迹用微点坐标，统计和进度保持独立', async () => {
  const { ready, state, nearby, respond } = fixture()
  const dispose = await ready()
  const card = buildStrategy(state.place, product)
  const spot = card.micro[1]
  const stop = makeStop(state.place, spot.name, card.peak)
  const visit = { ...stop, district: state.place.district, lng: spot.lng, lat: spot.lat, reach: 10 }
  const pitch = { ...visit, time: '09:00', purpose: 'pitch', trials: 3, leads: 2 }
  const research = { ...visit, time: '10:00', purpose: 'research', evidenceCount: 3 }
  const old = { ...pitch, purpose: undefined, opening: '市场调研 · 上次呢？' }
  let purpose = 'pitch'
  for (const target of [planDestination(stop), visitDestination(old, visitResult(old).purpose)]) {
    let selection
    const done = state.live.query(target.center, (next) => {
      selection = restoreSelection(target, next, buildStrategy(next, product).micro)
      purpose = selection?.purpose ?? purpose
    })
    assert.deepEqual(nearby.at(-1).point, position(state.place))
    assert.notDeepEqual(nearby.at(-1).point, position(pitch))
    respond(nearby.length - 1)
    await done
    assert.equal(selection.spotName, '园区西楼')
    assert.equal(purpose, target.purpose ?? 'pitch')
  }
  const visits = [pitch, research]
  assert.deepEqual([pitch, research, old].map(markerStatus), ['positive', 'positive', 'none'])
  const total = summarize(visits)
  assert.equal(total.rate, 20)
  assert.equal(total.regions[0].name, '杭州 · 余杭区')
  assert.equal(total.research.evidenceCount, 3)
  assert.equal(planProgress({ stops: [stop] }, visits).completed, 1)
  dispose()
})

test('快速定位、地图点击和切换用途共用取消机制，旧回调不能更改位置或清掉新请求的忙碌状态', async () => {
  const { ready, state, maps, respond, notices, queries } = fixture()
  const dispose = await ready()
  const initial = state.place
  const accepted = []
  const old = state.live.query(center, () => accepted.push('旧足迹'))
  maps[0].click({ lnglat: { ...center, lng: 120.02 } })
  respond(1)
  await old
  assert.equal(state.busy, true)
  assert.equal(state.place, initial)
  respond(2)
  await setImmediate()
  assert.equal(state.place.lng, 120.02)
  const cancelled = state.live.query(center, () => accepted.push('旧计划'))
  queries.cancel()
  respond(3)
  await cancelled
  assert.equal(state.busy, false)
  assert.deepEqual(accepted, [])
  assert.deepEqual(notices, [])
  assert.equal(state.place.lng, 120.02)
  dispose()
})

test('搜索被定位取代时不再查询周边，再次搜索取第一个有效坐标', async () => {
  const { ready, state, searches, respond, nearby, notices } = fixture()
  const dispose = await ready()
  const old = state.live.query('上次搜索')
  searches[0]('complete', { poiList: { pois: hits } })
  const next = state.live.query(center)
  await old
  assert.equal(nearby.length, 2)
  respond(1)
  await next
  assert.equal(state.place.lng, center.lng)
  const search = state.live.query('园区')
  searches[1]('complete', { poiList: { pois: [{ name: '缺坐标' }, ...hits] } })
  await setImmediate()
  assert.deepEqual(nearby[2].point, position(hits[0].location))
  respond(2)
  await search
  assert.equal(state.place.name, hits[0].name)
  assert.deepEqual(notices, [])
  dispose()
})

test('首查整体失败或超时回退演示，释放脚本配置和地图，迟到结果不再生效', async () => {
  for (const cause of ['error', 'timeout']) {
    const { start, load, host, timers, state, geo, nearby, maps, notices, tick, respond } = fixture()
    const dispose = start()
    load()
    if (cause === 'timeout') tick(6500)
    else {
      geo[0]('error')
      nearby[0].done('error')
    }
    await setImmediate()
    respond(0)
    await setImmediate()
    assert.equal(state.status, 'failed')
    assert.equal(state.place.source, 'demo')
    assert.equal(state.live, null)
    assert.equal(state.busy, false)
    assert.match(notices[0], /首次查询失败/)
    assert.equal(timers.size, 0)
    assert.equal('_AMapSecurityConfig' in host, false)
    dispose()
    assert.equal(maps[0].destroys, 1)
  }
})

test('首查仅有地址、仅有周边样本或服务正常但无样本时，保留实图并分别提示', async () => {
  for (const result of ['address', 'nearby', 'empty']) {
    const { start, load, geo, nearby, state, notices, timers } = fixture()
    const dispose = start()
    load()
    if (result === 'nearby') {
      geo[0]('error')
      nearby[0].done('complete', { poiList: { pois: hits } })
    } else {
      geo[0]('complete', address)
      if (result === 'address') nearby[0].done('error')
      else {
        nearby[0].done('no_data')
        await setImmediate()
        assert.equal(nearby[1].radius, 1000)
        nearby[1].done('no_data')
      }
    }
    await setImmediate()
    assert.equal(state.status, 'ready')
    assert.equal(state.busy, false)
    assert.equal(state.place.source, 'amap')
    assert.equal(state.place.rawPois.length, result === 'nearby' ? hits.length : 0)
    if (result === 'address') {
      assert.equal(state.place.name, address.regeocode.formattedAddress)
      assert.match(state.place.warning, /周边查询失败/)
    } else if (result === 'nearby') assert.match(state.place.warning, /区划信息不完整/)
    else {
      assert.match(state.place.warning, /暂无可核实/)
      assert.doesNotMatch(state.place.warning, /失败/)
    }
    assert.deepEqual(notices, [])
    assert.equal(timers.size, 0)
    dispose()
  }
})

test('后续查询超时、搜索无匹配和定位失败均保留上个选点，仍可继续查询', async () => {
  const { ready, state, geo, nearby, searches, tick, notices, respond } = fixture()
  const dispose = await ready()
  const original = state.place
  const accepted = []
  const timeout = state.live.query(center, (p) => accepted.push(p))
  tick(6500)
  await timeout
  respond(1)
  const search = state.live.query('不存在')
  searches[0]('no_data')
  await search
  const failed = state.live.query(center, (p) => accepted.push(p))
  geo[2]('error')
  nearby[2].done('error')
  await failed
  assert.equal(state.place, original)
  assert.equal(state.status, 'ready')
  assert.equal(state.busy, false)
  assert.deepEqual(accepted, [])
  assert.match(notices[0], /保留原选点/)
  assert.match(notices[1], /没有匹配/)
  assert.match(notices[2], /保留原选点/)
  const retry = state.live.query(center)
  respond(3)
  await retry
  assert.equal(state.place.lng, center.lng)
  dispose()
})

test('首查中或定位中清配置，旧连接和旧地图点击都无法恢复已清除的会话', async () => {
  for (const stage of ['initial', 'locating']) {
    const { start, load, state, host, timers, maps, nearby, respond, ready, notices } = fixture()
    let dispose, pending
    const accepted = []
    if (stage === 'initial') {
      dispose = start()
      load()
    } else {
      dispose = await ready()
      pending = state.live.query(center, (p) => accepted.push(p))
    }
    const old = state.live
    const count = nearby.length
    dispose()
    const demo = start({})
    respond(count - 1)
    await pending
    await old?.query(center)
    maps[0].click?.({ lnglat: center })
    await setImmediate()
    assert.equal(nearby.length, count)
    assert.equal(maps[0].destroys, 1)
    assert.equal(state.live, null)
    assert.equal(state.status, 'demo')
    assert.equal(state.busy, false)
    assert.deepEqual(accepted, [])
    assert.deepEqual(notices, [])
    assert.equal(timers.size, 0)
    assert.equal('_AMapSecurityConfig' in host, false)
    demo()
  }
})

test('空配置、缺项和不支持的协议同步回退，脚本超时后迟到的加载回调无效', () => {
  const { start, host, state, tick, timers, maps, notices } = fixture()
  start({})()
  assert.equal(state.status, 'demo')
  assert.deepEqual(notices, [])
  start({ amapKey: config.amapKey })()
  assert.equal(state.status, 'failed')
  assert.match(notices.at(-1), /不完整/)
  host.location.protocol = 'file:'
  start()()
  assert.match(notices.at(-1), /HTTP/)
  assert.equal(timers.size, 0)
  host.location.protocol = 'https:'
  const dispose = start()
  tick(0)
  const late = host[Object.keys(host).find((name) => name.startsWith('meetpointMapReady'))]
  tick(12000)
  late()
  assert.equal(state.status, 'failed')
  assert.equal(maps.length, 0)
  assert.equal(timers.size, 0)
  assert.equal('_AMapSecurityConfig' in host, false)
  dispose()
})

test('清除加载中的配置再重连，旧插件回调不能启动首查或清理新连接', async () => {
  const { host, start, load, maps, state, ready, notices } = fixture()
  const plugin = host.AMap.plugin
  let late
  host.AMap.plugin = (_, done) => { late = done }
  const old = start()
  load()
  old()
  assert.equal('_AMapSecurityConfig' in host, false)
  host.AMap.plugin = plugin
  const dispose = await ready()
  const security = host._AMapSecurityConfig
  late()
  old()
  assert.equal(state.status, 'ready')
  assert.equal(host._AMapSecurityConfig, security)
  assert.equal(maps.length, 1)
  assert.deepEqual(notices, [])
  dispose()
  assert.equal('_AMapSecurityConfig' in host, false)
})

test('3D 初始化异常改用 2D，两种视图均失败则回退并释放配置', async () => {
  const { host, maps, state, ready, start, load, notices } = fixture()
  const View = host.AMap.Map
  host.AMap.Map = class extends View {
    constructor(mount, options) {
      if (options.viewMode === '3D') throw new Error('无 3D')
      super(mount, options)
    }
  }
  const dispose = await ready()
  assert.equal(maps[0].options.viewMode, '2D')
  assert.equal(state.live.canTilt, false)
  dispose()
  host.AMap.Map = class { constructor() { throw new Error('无地图') } }
  const clear = start()
  load()
  assert.equal(state.live, null)
  assert.equal(state.status, 'failed')
  assert.match(notices.at(-1), /初始化/)
  assert.equal('_AMapSecurityConfig' in host, false)
  clear()
})

test('清配置时即使 SDK 销毁抛错，仍清空地图容器并解除连接', async () => {
  const { ready, state, maps, mount, host, start } = fixture()
  const dispose = await ready()
  maps[0].destroy = () => { throw new Error('模拟销毁失败') }
  dispose()
  start({})()
  assert.equal(mount.cleared, true)
  assert.equal(state.live, null)
  assert.equal(state.status, 'demo')
  assert.equal('_AMapSecurityConfig' in host, false)
})

test('500 米去重后刚好 5 处不扩圈，4 处才扩圈，外圈超时保留内圈结果', async () => {
  const { ready, state, nearby, respond, tick } = fixture()
  const dispose = await ready()
  assert.deepEqual(nearby.map((call) => call.radius), [500])
  const pending = state.live.query(center)
  respond(1, [...hits.slice(0, 4), hits[0]])
  await setImmediate()
  assert.deepEqual(nearby.map((call) => call.radius), [500, 500, 1000])
  tick(6500)
  await pending
  assert.equal(state.place.rawPois.length, 4)
  assert.equal(state.place.radius, 500)
  assert.match(state.place.warning, /扩大范围失败/)
  assert.equal(state.status, 'ready')
  dispose()
})
