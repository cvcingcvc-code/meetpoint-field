import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { browser, config } from './amapBrowser.mjs'
import { loadAmap } from '../src/amapLoader.ts'
import { connectAmap, mapAvailability, position } from '../src/amapSession.ts'
import { featuredPlace, lastDemoPlace, mapSearchText, placeKeyword, searchDemo } from '../src/data.ts'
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
// 同一套模拟楼名供多个选点复用，坐标始终相对各次检索中心生成，避免跨城套用。
const nearbyHits = ([lng,lat]) => ['园区东楼', '园区西楼', '园区南楼', '园区北楼', '园区中楼'].map((name, i) => ({
  name, type: '写字楼', distance: 50 + i * 10, location: { lng, lat: lat + (50 + i * 10) / 111195 },
}))
const hits = nearbyHits(position(center))

// 真实加载器、查询与 POI 清洗。只替换浏览器、时钟和 SDK，按需释放回调。
function fixture(onBasemap) {
  const { host, scripts, tick, timers } = browser()
  const mount = { cleared: false, replaceChildren() { this.cleared = true } }
  const maps = [], geo = [], nearby = [], searches = [], notices = [], terms = []
  const state = { place: { source: 'demo' }, status: 'demo', busy: false, live: null }
  host.AMap = {
    plugin(_, done) { done() },
    Map: class {
      constructor(_, options) { this.options = options; this.destroys = 0; maps.push(this) }
      on(event, click) { this[event] = click }
      off(event, click) { if (this[event] === click) this[event] = undefined }
      getZoom() { return this.options.zoom }
      getCenter() { const [lng, lat] = this.options.center; return { lng, lat } }
      destroy() { this.destroys++ }
      setPitch() {}
    },
    Geocoder: class {
      getAddress(_, done) { geo.push(done) }
    },
    PlaceSearch: class {
      constructor(options) { this.options = options }
      search(term, done) { terms.push([term, this.options.city, this.options.citylimit]); searches.push(done) }
      searchNearBy(_, point, radius, done) { nearby.push({ point, radius, done }) }
    },
  }
  const events = {
    onBasemap,
    onCandidates(prompt) { state.prompt = prompt },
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
  function start(input = config, initialTarget = { lng: 120.005, lat: 30.289 }, preferredCity) {
    return connectAmap(input, mount, { loadAmap, spatial, queries, initialTarget, preferredCity }, events, host)
  }
  function load() {
    tick(0)
    const script = scripts.at(-1)
    const callback = new URL(script.src).searchParams.get('callback')
    host[callback]()
  }
  function respond(i, pois = nearbyHits(nearby[i].point)) {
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
  return { host, mount, tick, timers, maps, geo, nearby, searches, terms, state, notices, start, load, respond, ready, queries }
}

test('新用户默认上海模速空间，保留有效旧选点，只纠正目标园区的听写别名', () => {
  assert.equal(lastDemoPlace().id, 'sh-mosu')
  assert.equal(lastDemoPlace('old-place'), featuredPlace)
  assert.equal(lastDemoPlace('hz-tech').name, '梦想小镇')
  assert.equal(placeKeyword(featuredPlace), '上海 徐汇 模速空间')
  for (const term of ['模式空间', '上海 徐汇 模速空间', '上海市徐汇区模式空间']) {
    assert.equal(mapSearchText(term), '上海 徐汇 模速空间')
    assert.equal(searchDemo(term)[0], featuredPlace)
  }
  for (const other of ['北京 模式空间', '模式空间咖啡', '上海模式空间店']) {
    assert.equal(mapSearchText(other), other)
  }
})

test('首查等待关键词返回有效中心才创建高德地图，同词复用首次结果', async () => {
  const { start, load, searches, maps, geo, nearby, state } = fixture()
  const keyword = placeKeyword(featuredPlace)
  const stop = start(config, keyword)
  load()
  assert.deepEqual([searches.length, maps.length, geo.length, nearby.length], [1, 0, 0, 0])
  const location = { lng: 121.45, lat: 31.17 }
  searches[0]('complete', { poiList: { pois: [{}, { name: '模速空间', location }] } })
  await setImmediate()
  assert.equal(maps[0].options.viewMode, '2D')
  assert.deepEqual(maps[0].options.center, [location.lng, location.lat])
  assert.deepEqual(nearby[0].point, maps[0].options.center)
  geo[0]('complete', { regeocode: { addressComponent: { province: '上海市', district: '徐汇区' } } })
  nearby[0].done('complete', { poiList: { pois: hits.map(p => ({ ...p, location })) } })
  await setImmediate()
  assert.equal(state.status, 'ready')
  assert.equal(state.place.name, '模速空间')
  assert.equal(state.place.source, 'amap')
  assert.equal(state.place.city, '上海市')
  assert.equal(state.place.district, '徐汇区')
  assert.deepEqual(state.place.rawPois.map(p => p.name), hits.map(p => p.name))
  await state.live.query(keyword)
  assert.deepEqual([searches.length, maps.length, geo.length, nearby.length], [1, 1, 1, 1])
  stop()
})

test('关键词首查无结果或中途断开时保留演示，迟到的结果不会重建地图', async () => {
  for (const cancel of [false, true]) {
    const { start, load, maps, searches, geo, nearby, state, notices } = fixture()
    const stop = start(config, placeKeyword(featuredPlace))
    load()
    if (cancel) stop()
    else {
      searches[0]('no_data')
      await setImmediate()
      assert.equal(searches.length, 2)
      searches[1]('no_data')
    }
    await setImmediate()
    searches[0]('complete', { poiList: { pois: [{ name: '迟到的结果', location: center }] } })
    await setImmediate()
    assert.equal(state.place.source, 'demo')
    assert.equal(state.live, null)
    assert.equal(state.busy, false)
    assert.deepEqual([maps.length, geo.length, nearby.length], [0, 0, 0])
    if (cancel) assert.equal(notices.length, 0)
    else {
      assert.equal(state.status, 'failed')
      assert.match(notices[0], /没有找到这个地点/)
    }
    stop()
  }
})

test('首查同城补查一次，单条短名称结果也先核对地址，确认后再查周边', async () => {
  const { start, load, terms, maps, searches, state, geo, nearby } = fixture()
  const stop = start(config, '上海 徐汇 模速空间')
  load()
  searches[0]('complete', { poiList: { pois: [] } })
  await setImmediate()
  assert.deepEqual(terms, [['上海 徐汇 模速空间', '上海', true], ['模速空间', '上海', true]])
  const match = { name: '模速空间', cityname: '上海市', adname: '徐汇区', location: { lng: 121.4, lat: 31.1 } }
  searches[1]('complete', { poiList: { pois: [match] } })
  await setImmediate()
  assert.equal(state.prompt.shortened, true)
  assert.deepEqual([maps.length, geo.length, nearby.length], [0, 0, 0])
  state.prompt.select(state.prompt.options[0])
  await setImmediate()
  assert.deepEqual([maps.length, geo.length, nearby.length], [1, 1, 1])
  geo[0]('complete', { regeocode: { addressComponent: { city: '上海市', district: '徐汇区' } } })
  nearby[0].done('complete', { poiList: { pois: nearbyHits(nearby[0].point) } })
  await setImmediate()
  assert.equal(state.place.districtVerified, true)
  assert.equal(state.status,'ready')
  stop()
})

test('凭据、域名、网络异常不补查，停止后旧补查不能打开选择框', async () => {
  for (const [status, reply, expected] of [
    ['error', { info: 'INVALID_USER_SCODE' }, /同一条/],
    ['error', { infocode: 10006 }, /域名白名单/],
    ['no_data', { info: 'INVALID_USER_KEY' }, /未接受/],
    ['error', 'unknown-private-response', /地点首次查询失败/],
    ['no_data', undefined, null],
  ]) {
    const { start, load, searches, maps, notices, state } = fixture()
    const stop = start(config, '上海 徐汇 模速空间')
    load()
    searches[0](status, reply)
    await setImmediate()
    if (expected) {
      assert.equal(searches.length, 1)
      assert.match(notices[0],expected)
      assert.equal(state.status,'failed')
      stop()
    } else {
      stop()
      searches[1]('complete',{ poiList: { pois: hits } })
      await setImmediate()
      assert.equal(notices.length, 0)
    }
    assert.ok(!state.prompt)
    assert.equal(maps.length, 0)
  }
})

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
  const { ready, state, maps, respond, notices, queries, tick } = fixture()
  const dispose = await ready()
  const initial = state.place
  const accepted = []
  const old = state.live.query(center, () => accepted.push('旧足迹'))
  maps[0].click({ lnglat: { ...center, lng: 120.02 } })
  respond(1)
  await old
  assert.equal(state.busy, true)
  assert.equal(state.place, initial)
  tick(220)
  await setImmediate()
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

test('搜索被定位取代时不再查询周边，再次搜索多个地点须手动选择，排除无坐标结果', async () => {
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
  assert.equal(nearby.length, 2)
  assert.equal(state.prompt.options.length, hits.length)
  state.prompt.select(state.prompt.options[1])
  await setImmediate()
  assert.deepEqual(nearby[2].point, position(hits[1].location))
  respond(2)
  await search
  assert.equal(state.place.name, hits[1].name)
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
      nearby[0].done('complete', { poiList: { pois: nearbyHits(nearby[0].point) } })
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
  assert.equal(state.live.canTilt, true)
  state.live.switchView()
  assert.equal(maps[0].destroys, 1)
  assert.equal(state.live.map.options.viewMode, '2D')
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

test('SDK 未抛错但实际只返回 2D 时，关闭 3D 入口并保留选点，不重复首查', async () => {
  const { ready, state, maps, geo, nearby, notices, host } = fixture()
  host.AMap.Map.prototype.getViewMode = () => '2D'
  const stop = await ready()
  const first = state.place
  state.live.switchView()
  assert.equal(state.live.tilt, false)
  assert.equal(state.live.canTilt, false)
  assert.match(notices.at(-1), /恢复轻量 2D/)
  assert.equal(state.place, first)
  assert.deepEqual(maps.map((m) => m.options.viewMode), ['2D', '3D', '2D'])
  assert.deepEqual(maps.map((m) => m.destroys), [1, 1, 0])
  assert.deepEqual([geo.length, nearby.length], [1, 1])
  stop()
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

test('首查使用轻量 2D，按需重建 3D 再返回；保留视口、不重复查地点，旧监听失效', async () => {
  const { ready, state, maps, nearby, geo, searches, timers, tick } = fixture()
  const dispose = await ready()
  const first = state.place
  const old = maps[0].click
  let clears = 0
  state.live.clearOverlays = () => clears++
  assert.equal(maps[0].options.viewMode, '2D')
  assert.equal(maps[0].options.showBuildingBlock, false)
  assert.equal(maps[0].options.pitch, 0)
  maps[0].options.center = [121.44, 31.18]
  maps[0].options.zoom = 13
  state.live.switchView()
  assert.equal(clears, 1)
  assert.equal(maps[0].click, undefined)
  assert.equal(state.live.tilt, true)
  assert.equal(maps[1].options.viewMode, '3D')
  assert.equal(maps[1].options.pitch, 38)
  assert.deepEqual(maps[1].options.center, [121.44, 31.18])
  assert.equal(maps[1].options.zoom, 13)
  old({ lnglat: center })
  state.live.switchView()
  tick(220)
  await setImmediate()
  assert.equal(state.live.tilt, false)
  assert.equal(maps[2].options.viewMode, '2D')
  assert.deepEqual(maps[2].options.center, [121.44, 31.18])
  assert.equal(state.place, first)
  assert.equal(timers.size, 0)
  assert.deepEqual([geo.length, nearby.length, searches.length], [1, 1, 0])
  dispose()
  assert.deepEqual(maps.map((m) => m.destroys), [1, 1, 1])
})

test('10 次快速点击只在 220 ms 后查末次坐标，显式定位和搜索抢先，取消或卸载不留定时器', async () => {
  const { ready, state, maps, nearby, geo, searches, timers, tick, respond, queries } = fixture()
  const dispose = await ready()
  const click = (lng) => maps[0].click({ lnglat: { ...center, lng } })
  for (let i = 0; i < 10; i++) {
    if (i) tick(60)
    click(120.1 + i / 100)
  }
  tick(219)
  await setImmediate()
  assert.equal(timers.size, 1)
  assert.equal(geo.length, 1)
  assert.equal(state.busy, true)
  tick(1)
  await setImmediate()
  assert.deepEqual([geo.length, nearby.length, searches.length], [2, 2, 0])
  assert.deepEqual(nearby[1].point, [120.1 + 9 / 100, center.lat])
  respond(1)
  await setImmediate()
  assert.equal(state.busy, false)
  click(center.lng)
  const restore = state.live.query(center)
  assert.equal(geo.length, 3)
  respond(2)
  await restore
  click(121)
  const search = state.live.query('上海')
  assert.equal(searches.length, 1)
  searches[0]('no_data')
  await search
  click(122)
  queries.cancel()
  assert.equal(timers.size, 0)
  assert.equal(state.busy, false)
  click(123)
  dispose()
  tick(220)
  await setImmediate()
  assert.equal(timers.size, 0)
  assert.equal(state.busy, false)
  assert.equal(geo.length, 3)
})

test('相同搜索共享在途请求和 45 秒缓存，仅最后回调有效；不混用关键词、精确坐标或新配置', async () => {
  const { ready, state, searches, geo, respond, tick } = fixture()
  const dispose = await ready()
  const accepted = []
  const a = state.live.query(' 匹配点 ', () => accepted.push('早'))
  const b = state.live.query('匹配点', () => accepted.push('晚'))
  assert.equal(searches.length, 1)
  searches[0]('complete', { poiList: { pois: [{ name: '匹配点', location: center }] } })
  await setImmediate()
  assert.equal(geo.length, 2)
  respond(1)
  await Promise.all([a, b])
  assert.deepEqual(accepted, ['晚'])
  tick(44_999)
  await state.live.query('匹配点')
  assert.equal(state.place.name, '匹配点')
  assert.equal(searches.length, 1)
  tick(1)
  const expired = state.live.query('匹配点')
  assert.equal(searches.length, 2)
  searches[1]('no_data')
  await expired
  for (const lng of [center.lng, center.lng + 0.000001]) {
    const n = geo.length
    const p = state.live.query({ ...center, lng })
    assert.equal(geo.length, n + 1)
    respond(n)
    await p
  }
  await state.live.query(center)
  assert.equal(geo.length, 4)
  assert.equal(state.place.name, '演示园区')
  dispose()
})

test('同坐标回定位共用结果，错序响应不能改写新位置；缓存条数有上限', async () => {
  const { ready, state, geo, respond } = fixture()
  const dispose = await ready()
  const a = state.live.query(center)
  const b = state.live.query(center)
  assert.equal(geo.length, 2)
  const next = state.live.query({ ...center, lng: 120.031 })
  respond(2)
  await next
  respond(1)
  await Promise.all([a, b])
  assert.equal(state.place.lng, 120.031)
  for (let i = 0; i < 16; i++) {
    const pending = state.live.query({ ...center, lng: 121 + i / 100 })
    respond(i + 3)
    await pending
  }
  const oldest = state.live.query({ ...center, lng: 120.031 })
  assert.equal(geo.length, 20)
  respond(19)
  await oldest
  dispose()
})

test('部分失败和超时不缓存，断开后重新连接不复用旧结果', async () => {
  const { ready, start, load, state, geo, nearby, respond, tick } = fixture()
  const dispose = await ready()
  const partial = state.live.query(center)
  geo[1]('error')
  nearby[1].done('complete', { poiList: { pois: nearbyHits(nearby[1].point) } })
  await partial
  assert.match(state.place.warning, /区划信息不完整/)
  const timeout = state.live.query(center)
  assert.equal(geo.length, 3)
  tick(6500)
  await timeout
  const retry = state.live.query(center)
  respond(3)
  await retry
  await state.live.query(center)
  assert.equal(geo.length, 4)
  dispose()
  const stop = start({ ...config, amapKey: 'new mock' })
  load()
  respond(4)
  await setImmediate()
  const fresh = state.live.query(center)
  assert.equal(geo.length, 6)
  respond(5)
  await fresh
  stop()
})

test('视口读取异常时不拆除原地图，正常切换则取消等待中的点击并保留卫星图层', async () => {
  const { ready, state, maps, nearby, geo, timers, tick, notices, host } = fixture()
  const stop = await ready()
  const initial = state.live
  const view = maps[0]
  view.getCenter = () => { throw new Error('暂时不可读') }
  initial.switchView()
  assert.equal(state.live, initial)
  assert.match(notices.at(-1), /保留当前视图/)
  assert.equal(view.destroys, 0)
  delete view.getCenter
  const added = []
  host.AMap.Map.prototype.add = (layer) => added.push(layer)
  const satellite = {}
  initial.satellite = satellite
  view.click({ lnglat: center })
  tick(219)
  initial.switchView()
  tick(1)
  await setImmediate()
  assert.equal(state.live.tilt, true)
  assert.equal(state.live.satellite, satellite)
  assert.deepEqual(added, [satellite])
  assert.equal(timers.size, 0)
  assert.equal(state.busy, false)
  assert.deepEqual([geo.length, nearby.length], [1, 1])
  stop()
})

test('扩圈成功合并去重后复用，地址或样本缺失时允许重新查询', async () => {
  const { ready, state, nearby, geo, respond } = fixture()
  const stop = await ready()
  const initial = state.live.query(center)
  respond(1, hits.slice(0, 4))
  await setImmediate()
  const outer = { ...hits[4], distance: 680, location: { ...center, lat: center.lat + 680 / 111195 } }
  nearby[2].done('complete', { poiList: { pois: [hits[0], outer] } })
  await initial
  assert.deepEqual(nearby.map((entry) => entry.radius), [500, 500, 1000])
  assert.equal(state.place.radius, 1000)
  assert.equal(state.place.rawPois.length, 5)
  assert.match(state.place.warning, /已扩大/)
  await state.live.query(center)
  assert.equal(geo.length, 2)
  const other = { ...center, lng: 121 }
  const empty = state.live.query(other)
  geo[2]('complete', address)
  nearby[3].done('no_data')
  await setImmediate()
  nearby[4].done('no_data')
  await empty
  assert.equal(state.place.source, 'amap')
  assert.equal(state.place.rawPois.length, 0)
  const retry = state.live.query(other)
  assert.equal(geo.length, 4)
  geo[3]('no_data')
  nearby[5].done('complete', { poiList: { pois: nearbyHits(nearby[5].point) } })
  await retry
  assert.match(state.place.warning, /区划信息不完整/)
  const complete = state.live.query(other)
  assert.equal(geo.length, 5)
  geo[4]('complete', address)
  nearby[6].done('complete', { poiList: { pois: nearbyHits(nearby[6].point) } })
  await complete
  assert.equal(state.place.district, '余杭区')
  stop()
})

test('跨城市同名结果先确认，初次取消或断开不建图也不查周边', async () => {
  for (const cancel of ['user', 'dispose']) {
    const { start, load, maps, searches, state, geo, nearby } = fixture()
    const stop = start(config, '上海 徐汇 模速空间')
    load()
    const a = { name: '模速空间', cityname: '上海市', adname: '徐汇区', location: { lng: 121.4, lat: 31.1 } }
    searches[0]('complete', { poiList: { pois: [{ ...a, cityname: '杭州市', location: center }, a, a] } })
    await setImmediate()
    const prompt = state.prompt
    assert.equal(prompt.options.length, 2)
    assert.equal(prompt.options[0].city, '上海市')
    assert.equal(prompt.options[1].conflict, true)
    assert.equal(state.busy, true)
    if (cancel === 'user') prompt.select()
    else stop()
    prompt.select(prompt.options[0])
    await setImmediate()
    assert.equal(state.prompt, null)
    assert.equal(state.busy, false)
    assert.equal(state.place.source, 'demo')
    assert.deepEqual([maps.length, geo.length, nearby.length], [0, 0, 0])
    stop()
  }
})

test('同名选点再次搜索允许改选，取消、后续定位和旧弹窗都不能误选第一项', async () => {
  const { ready, searches, state, respond, geo } = fixture()
  const stop = await ready()
  const query = async () => {
    const p = state.live.query('园区')
    searches.at(-1)('complete', { poiList: { pois: hits } })
    await setImmediate()
    return { promise: p, prompt: state.prompt }
  }
  const first = await query()
  first.prompt.select(first.prompt.options[1])
  await setImmediate()
  respond(1)
  await first.promise
  const previous = state.place
  const second = await query()
  second.prompt.select()
  await second.promise
  assert.equal(state.place, previous)
  assert.equal(geo.length, 2)
  const third = await query()
  const newer = state.live.query(center)
  third.prompt.select(third.prompt.options[0])
  respond(2)
  await Promise.all([newer, third.promise])
  assert.equal(state.prompt, null)
  assert.equal(state.place.lng, center.lng)
  assert.equal(geo.length, 3)
  stop()
})

test('逆地理与搜索区域冲突时保留原选点，服务错误只展示已知原因', async () => {
  const { ready, state, searches, respond, notices } = fixture()
  const stop = await ready()
  const previous = state.place
  const p = state.live.query('上海 徐汇 模速空间')
  searches[0]('complete', { poiList: { pois: [{ name:'模速空间', location:center }] } })
  await setImmediate()
  respond(1)
  await p
  assert.equal(state.place, previous)
  assert.match(notices.at(-1), /行政区不一致/)
  for (const info of ['INVALID_USER_DOMAIN', 'private-test-only']) {
    const pending = state.live.query('模拟查询')
    searches.at(-1)('error', { info })
    await pending
    assert.doesNotMatch(notices.at(-1), /private-test-only/)
    if (info === 'INVALID_USER_DOMAIN') assert.match(notices.at(-1), /域名白名单/)
  }
  stop()
})

test('地点就绪与底图完成独立，重建视图不消耗查询，旧图完成事件与定时器均不能越界',async()=>{
  const bases=[]
  const { ready, maps, tick, state, timers, geo, nearby }=fixture(status=>bases.push(status))
  const stop=await ready()
  const late=maps[0].complete
  assert.deepEqual(bases,['loading'])
  tick(9001)
  assert.deepEqual(bases,['loading','delayed'])
  const first=state.place
  state.live.retryView()
  assert.equal(maps.length,2)
  assert.equal(state.place,first)
  late()
  assert.equal(bases.at(-1),'loading')
  maps[1].complete()
  tick(9300)
  assert.equal(bases.at(-1),'complete')
  assert.deepEqual([geo.length,nearby.length],[1,1])
  state.live.switchView()
  const last=maps.at(-1).complete
  stop()
  const n=bases.length
  tick(10000)
  last()
  assert.equal(bases.length,n)
  assert.equal(timers.size,0)
})

test('坐标查询区分逆地理失败与无结果，不能报告已经搜索了地名；不转发服务原始内容', async () => {
  const { mapCheck } = await import('../src/amapCheck.ts')
  for (const [status, message] of [['error',/逆地理失败/], ['no_data',/逆地理无结果/]]) {
    const {start,load,state,geo,nearby}=fixture()
    const stop=start()
    load()
    geo[0](status, status==='error'?{info:'raw-private'}:undefined)
    nearby[0].done('complete',{poiList:{pois:nearbyHits(nearby[0].point)}})
    await setImmediate()
    assert.equal(state.status,'ready')
    const report=mapCheck(state.status,'delayed',state.place,'')
    assert.match(report,/坐标选点/)
    assert.match(report,message)
    assert.match(report,/区划待核对.*5 个可用样本.*底图未就绪/)
    assert.doesNotMatch(report,/raw-private|园区|地点检索已返回/)
    stop()
  }
})

test('把地名命中的地址与逆地理地址分别留给人核对，区划冲突时拒绝更新', async () => {
  const { mapCheck } = await import('../src/amapCheck.ts')
  const {start,load,state,geo,nearby,searches,maps}=fixture()
  const stop=start(config,'上海 徐汇 模速空间')
  load()
  const loc={lng:121.4,lat:31.1}
  searches[0]('complete',{poiList:{pois:[{name:'模速空间',cityname:'上海市',adname:'徐汇区',
    address:'测试入口甲',location:loc}]}})
  await setImmediate()
  assert.equal(maps.length,1)
  geo[0]('complete',{regeocode:{formattedAddress:'测试道路乙',addressComponent:{province:'上海市',district:'徐汇区'}}})
  nearby[0].done('complete',{poiList:{pois:nearbyHits(nearby[0].point)}})
  await setImmediate()
  assert.equal(state.place.address,'测试道路乙')
  assert.equal(state.place.searchAddress,'测试入口甲')
  const report=mapCheck(state.status,'complete',state.place,'')
  assert.match(report,/SDK.*插件.*地点检索已返回.*逆地理已返回.*已核对区划/)
  assert.doesNotMatch(report,/模速空间|测试|徐汇|121\.4|31\.1/)
  stop()
})

test('坏的周边响应与正常空列表有别，不拿一次错误触发付费扩圈',async()=>{
  const {start,load,state,geo,nearby}=fixture()
  const stop=start()
  load()
  geo[0]('complete',address)
  nearby[0].done('complete',{poiList:{}})
  await setImmediate()
  assert.equal(nearby.length,1)
  assert.equal(state.place.nearbyFailed,true)
  assert.match(state.place.warning,/周边查询失败/)
  assert.equal(state.place.rawPois.length,0)
  stop()
})

test('剔除跨市、跨区和坐标超出范围的场所后再判断扩圈，保留同城别名与无区划的近点', async () => {
  const { start, load, geo, nearby, state } = fixture()
  const stop = start(config, center)
  load()
  const rejected = [
    { ...hits[0], name: '测试异市', cityname:'上海市' },
    { ...hits[1], name: '测试异区', city:'杭州', district:'西湖区' },
    { ...hits[2], name: '测试远点', location: {lng:120.2,lat:30.28}, distance: 12 },
  ]
  const valid = hits.slice(0,4).map((h,i)=> i===0 ? {...h, cityname:'杭州市',adname:'余杭区'} : h)
  nearby[0].done('complete',{poiList:{pois:[...rejected,...valid]}})
  await setImmediate()
  assert.equal(nearby.length,1)
  geo[0]('complete',address)
  await setImmediate()
  assert.deepEqual(nearby.map(q => q.radius), [500,1000])
  nearby[1].done('complete',{poiList:{pois:[...rejected,...valid, hits[4]]}})
  await setImmediate()
  assert.equal(state.status,'ready')
  assert.equal(state.place.radius,1000)
  assert.deepEqual(state.place.rawPois.map(p => p.name),hits.map(h => h.name))
  assert.match(state.place.warning,/剔除.*区划/)
  assert.equal(nearby.length,2)
  stop()
})

test('逆地理明确报配额或鉴权错误时，不再为缺少样本发起第二次周边请求', async () => {
  const { start, load, geo, nearby, state } = fixture()
  const stop = start(config, center)
  load()
  nearby[0].done('complete',{poiList:{pois:hits.slice(0,3)}})
  geo[0]('error',{info:'USER_DAILY_QUERY_OVER_LIMIT'})
  await setImmediate()
  assert.equal(nearby.length,1)
  assert.equal(state.place.radius,500)
  assert.equal(state.place.districtVerified,false)
  assert.match(state.place.warning,/额度/)
  stop()
})

test('选中缺区划的近名或同名候选不等于同意跨区，冲突时不再扩圈', async () => {
  for (const missing of ['district', 'city']) {
    const { ready, state, searches, geo, nearby, notices } = fixture()
    const stop = await ready()
    const previous = state.place
    const pending = state.live.query('上海 徐汇 模速空间')
    const choice = { name: '模速空间（示例）', location: center, cityname: missing === 'city' ? '' : '上海市' }
    searches[0]('complete', { poiList: { pois: [choice] } })
    await setImmediate()
    state.prompt.select(state.prompt.options[0])
    await setImmediate()
    geo[1]('complete', missing === 'city' ? address : {
      regeocode: { addressComponent: { city: '上海市', district: '浦东新区' } },
    })
    nearby[1].done('complete', { poiList: { pois: [] } })
    await setImmediate()
    if (nearby[2]) nearby[2].done('complete', { poiList: { pois: hits } })
    await pending
    assert.equal(state.place.id, previous.id, missing)
    assert.equal(nearby.length, 2, '区划冲突不应扩大半径')
    assert.match(notices.at(-1), /行政区不一致/)
    stop()
  }
})

test('用户在候选列表明确选了其他城市，可以切换，仍以该城市核对逆地理', async () => {
  const { ready, state, searches, respond, notices } = fixture()
  const stop = await ready()
  const pending = state.live.query('上海 徐汇 模速空间')
  searches[0]('complete', { poiList: { pois: [{ name: '模速空间', cityname: '杭州市', location: center }] } })
  await setImmediate()
  assert.equal(state.prompt.options[0].conflict, true)
  state.prompt.select(state.prompt.options[0])
  await setImmediate()
  respond(1)
  await pending
  assert.equal(state.place.lng, center.lng)
  assert.equal(state.place.district, '余杭区')
  assert.deepEqual(notices, [])
  stop()
})

test('未声明城市时唯一同名结果如缺城市，逆地理也不能悄悄切到异地', async () => {
  const { start, state, load, searches, respond, notices, nearby, geo } = fixture()
  const stop = start(config, { lng:121.4, lat:31.1 }, () => state.place.city)
  load()
  geo[0]('complete', { regeocode: { addressComponent: { province:'上海市', district:'徐汇区' } } })
  nearby[0].done('complete', { poiList: { pois:nearbyHits(nearby[0].point) } })
  await setImmediate()
  const previous = state.place
  const pending = state.live.query('办公楼')
  searches[0]('complete', { poiList: { pois: [{ name:'办公楼', location:{...center, lng:120.02} }] } })
  await setImmediate()
  respond(1)
  await pending
  assert.equal(state.place.id, previous.id)
  assert.match(notices.at(-1), /行政区不一致/)
  stop()
})
