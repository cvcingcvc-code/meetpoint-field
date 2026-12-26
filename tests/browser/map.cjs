// 只允许本机页面。模拟数据标在页面截图上，绝不向外部发送占位配置。
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const url = process.env.MEETPOINT_URL || 'http://127.0.0.1:5173/'
assert.equal(new URL(url).hostname, '127.0.0.1')

function mockSDK() {
  const sdk = window.fixture = { counts: [0, 0, 0], last: null, maps: [], centers: [] }
  const point = (lng) => ({ lng, lat: 31 })
  const fixturePOI = (lng, cityname, adname, address, name = '模速空间') =>
    ({ name, location: point(lng), type: '公司企业', cityname, adname, address })
  const options = [
    fixturePOI(120, '杭州市', '余杭区', '测试异地入口'),
    fixturePOI(121.001, '上海市', '徐汇区', '测试东侧入口'),
    fixturePOI(121.002, '上海市', '徐汇区', '测试西侧入口'),
  ]
  class Overlay {
    constructor({ map, content, position, anchor }) {
      this.element = content
      if (!content) return
      content.style.position='absolute'
      content.style.top = '51%'
      content.style.transform = anchor === 'bottom-center' ? 'translate(-50%,-100%)' : 'translate(-50%,-50%)'
      content.style.left = (10 + 22 * Math.round((position[0] - map.origin) * 1000)) + '%'
      map.mount.append(content)
    }
    on(_, fn) { this.tap = fn }
    off() { this.tap = null }
  }
  window.AMap = {
    plugin(_, cb) { cb() },
    Map: class {
      constructor(mount, config) {
        this.mount = mount
        this.origin = config.center[0]
        sdk.maps.push(this)
        const warn = document.createElement('div')
        warn.textContent = '测试专用 · 高德 SDK 模拟，非真实地图'
        warn.style.cssText = 'text-align:left;color:#a34513;font-size:12px;padding:60px 0 0 12px;max-width:54%'
        mount.append(warn)
      }
      on(event, cb) { this[event] = cb }
      off(event) { this[event] = null }
      getCenter() { return point(this.origin) }
      getZoom() { return this.zoom ?? 15 }
      setZoom(n) { this.zoom=n }
      setZoomAndCenter(_, p) { sdk.centers.push(p) }
      setFitView() {}
      destroy() { this.mount.replaceChildren() }
      remove(item) { item.element?.remove() }
    },
    Marker: Overlay, Circle: Overlay, Polyline: Overlay,
    Geocoder: class {
      getAddress([lng], cb) {
        sdk.counts[1]++
        const [city, district] = lng === 120 ? ['杭州','余杭区'] : lng === 114 ? ['深圳市','南山区']
          : lng === 121.4 ? ['上海市','浦东新区'] : ['上海市','徐汇区']
        cb('complete', { regeocode: { aois: [{name:'模拟园区范围'},{name:[]}], formattedAddress: '模拟地址 ' + lng, addressComponent: { city, district } } })
      }
    },
    PlaceSearch: class {
      constructor(opts) { this.opts = opts }
      search(q, cb) {
        sdk.counts[0]++
        sdk.last = [q, this.opts.city, this.opts.citylimit]
        if (window.testShortName && sdk.counts[0] === 1) return cb('no_data')
        if (window.testShortName) return cb('complete', { poiList: { pois: [options[1]] } })
        if (q === '上海 徐汇 模拟缺区') return cb('complete', {
          poiList: { pois: [fixturePOI(121.4, '上海市', '', '模拟待核地址', '模拟缺区分店')] },
        })
        if (q === '无样本站') return cb('complete',{poiList:{pois:[fixturePOI(121.5,'上海市','徐汇区','测试空集',q)]}})
        if (q === '模拟故障') return cb('error', { info: 'INVALID_USER_DOMAIN' })
        if (q === '模拟空地点') return cb('no_data')
        const pois = q.includes('深圳') ? [fixturePOI(114,'深圳市','南山区','模拟地址','测试园区')]
          : q === '上海冲突' ? [fixturePOI(120,'上海市','徐汇区','模拟地址','上海冲突')]
          : [options[0], options[1], {}, options[2], options[1]]
        cb('complete', {poiList:{pois}})
      }
      searchNearBy(_, [lng], radius, cb) {
        sdk.counts[2]++
        if (lng === 121.5 || lng === 121.4) return cb('no_data')
        const pois = Array.from({ length: 5 }, (_, i) => ({
          name: i < 2 ? '测试同名办公楼' : '测试园区' + i, type:'写字楼', address: '示例' + (i + 1) + '号',
          location: point(lng + (i+1)/1000),
        }))
        if (lng === 121.001) {
          // 两个不同门店可能共享同一楼宇坐标。
          pois[2].location = pois[0].location
          pois[2].name = '测试同楼门店'
        }
        if (lng === 121.002) pois.push(
          { ...fixturePOI(lng + .001, '上海市', '静安区', '模拟', '测试越区总部'), distance:15 },
          { ...fixturePOI(lng + .002, '杭州市', '余杭区', '模拟', '测试异市'), distance:12 },
          { ...fixturePOI(lng + .1, '上海市', '徐汇区', '模拟', '测试远点'), distance:10 },
        )
        cb('complete', {poiList:{pois}})
      }
    },
  }
  window[new URL(document.currentScript.src).searchParams.get('callback')]()
}

;(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--disable-webgl'] })
  try {
    for (const width of [1280,390,320]) {
      const p = await b.newPage({ viewport:{width,height:width === 320 ? 620 : 844}, locale:'zh-CN', isMobile: width < 600, hasTouch: width < 600 })
      const errors = []
      p.on('pageerror', e => errors.push(e.message))
      p.setDefaultTimeout(8000)
      await p.route('**/*', r => {
        const u = new URL(r.request().url())
        if (u.origin === new URL(url).origin) return r.continue()
        if (u.hostname === 'webapi.amap.com' && u.pathname === '/maps')
          return r.fulfill({ contentType:'text/javascript',body:'(' + mockSDK.toString() + ')()' })
        errors.push(u.hostname)
        return r.abort()
      })
      const btn = name => p.getByRole('button',{name,exact:typeof name === 'string'})
      const tap = async name => width < 600 ? btn(name).tap() : btn(name).click()
      const search = async value => {
        const input = p.getByLabel('搜索地点')
        await input.fill(value)
        await input.press('Enter')
      }
      const count = () => p.evaluate(() => fixture.counts)
      async function checkMarkers() {
        const markers = await p.locator('.amap-spot').evaluateAll(items => items.map(item => {
          const {left,top,right,bottom} = item.getBoundingClientRect()
          return {left,top,right,bottom}
        }))
        assert.equal(markers.length,3)
        for (const [index,a] of markers.entries()) {
          assert.ok(a.right - a.left >= 34 && a.bottom - a.top >= 34)
          for (const b of markers.slice(0,index))
            assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
              '每个会面点都应能点到，包括同楼多个门店和长地名')
        }
      }
      const shot = async name => {
        await p.waitForTimeout(320)
        assert.deepEqual(await p.evaluate(() => [document.documentElement,...document.querySelectorAll('dialog[open],.place-options,.panel-foot,.intro,.scroll,.map-tools')].filter(el => el.scrollWidth > el.clientWidth + 2).map(el=>el.className)),[])
        await p.screenshot({path:'sdk-mock-'+name+'-'+width+'.png'})
      }
      await p.clock.install()
      await p.goto(url)
      await search('深圳 南山区 测试园区')
      assert.equal(await p.getByLabel('首查地点').inputValue(), '深圳 南山区 测试园区')
      await tap('关闭')
      await tap('连接高德')
      const webKey = p.getByLabel('Web 端 Key')
      const code = p.getByLabel(/安全密钥 securityJsCode/)
      await webKey.fill('placeholder-browser-test')
      assert.ok(await btn('应用配置').isDisabled())
      assert.match(await p.getByRole('alert').innerText(),/还缺配套/)
      await code.fill('placeholder-browser-test')
      assert.match(await p.getByRole('alert').innerText(),/同一个值/)
      await webKey.clear()
      assert.match(await p.getByRole('alert').innerText(),/还缺高德/)
      assert.equal(await p.evaluate(()=>!!window.fixture),false)
      await webKey.fill('placeholder-browser-test')
      await code.fill('placeholder-browser-code')
      await tap('应用配置')
      await p.locator('.place-options').waitFor()
      assert.equal(await p.locator('.place-options button').count(),3)
      assert.match(await p.locator('.place-options button').first().innerText(),/徐汇区/)
      assert.deepEqual(await count(),[1,0,0])
      assert.deepEqual(await p.evaluate(()=>fixture.last),['上海 徐汇 模速空间','上海',true])
      await shot('choice')
      await tap(/测试西侧入口/)
      await p.getByText(/高德周边检索/).waitFor()
      assert.equal(await p.evaluate(()=>fixture.maps[0].origin),121.002)
      assert.deepEqual(await count(), [1,1,1])
      await p.locator('.evidence summary').click()
      assert.match(await p.locator('.evidence').innerText(),/模拟园区范围/)
      assert.match(await p.locator('.warning').first().innerText(),/剔除与选点区划冲突/)
      assert.doesNotMatch(await p.locator('body').innerText(),/测试越区总部|测试异市|测试远点/)
      await shot('evidence')
      await checkMarkers()
      const location = await p.locator('.location-check').innerText()
      assert.match(location,/121\.00200, 31\.00000/)
      assert.match(location,/测试西侧入口/)
      assert.match(location,/模拟地址/)
      assert.doesNotMatch(await p.locator('.recommendations').innerText(),/全市/)
      await p.locator('.evidence summary').click()
      await p.clock.fastForward(9500)
      await btn('重载底图').waitFor()
      await shot('delayed')
      await tap('重载底图')
      await p.waitForFunction(()=>fixture.maps.length===2)
      await p.evaluate(()=>fixture.maps[1].complete())
      await p.getByText(/高德地图 · 点击查周边/).waitFor()
      assert.deepEqual(await count(),[1,1,1])
      assert.equal(await p.locator('.base-notice').count(),0)
      await tap('高德设置')
      assert.match(await p.locator('.map-check').innerText(), /已核对区划.*5 个可用样本.*底图已报告加载完成/)
      await tap('关闭')
      await tap('放大')
      assert.equal(await p.evaluate(()=>fixture.maps.at(-1).zoom),16)
      await tap('缩小')
      assert.equal(await p.evaluate(()=>fixture.maps.at(-1).zoom),15)
      assert.deepEqual(await count(),[1,1,1])
      await tap(/地图会面点 2 /)
      assert.match(await p.locator('.candidate.picked').innerText(),/示例2号/)
      assert.match(await p.locator('.candidate.picked').innerText(),/直线约/)
      const walk = new URL(await p.locator('.candidate.picked a').getAttribute('href'))
      assert.equal(walk.origin + walk.pathname, 'https://uri.amap.com/navigation')
      assert.equal(walk.searchParams.get('mode'),'walk')
      assert.match(walk.searchParams.get('to'),/示例2号/)
      assert.match(walk.searchParams.get('from'),/^121\.002,31,/)
      await tap('在地图看')
      assert.equal(await btn(/地图会面点 2 /).getAttribute('aria-pressed'),'true')
      await p.locator('.candidate > button').nth(2).click()
      assert.equal(await btn(/地图会面点 3 /).getAttribute('aria-pressed'),'true')
      await tap('验证产品')
      assert.deepEqual(await count(), [1,1,1])
      await p.evaluate(()=>window.scrollTo(0,0))
      await shot('linked')
      await search('模速空间')
      await tap('取消，保留当前选点')
      assert.deepEqual(await count(), [2,1,1])
      await search('模速空间')
      await tap(/测试东侧入口/)
      await p.waitForFunction(()=>fixture.counts[2]===2)
      assert.deepEqual(await count(),[3,2,2])
      await p.getByRole('button',{name:/地图会面点 .*测试同楼门店/}).waitFor()
      await checkMarkers()
      await tap(/地图会面点 .*测试同楼门店/)
      assert.match(await p.locator('.candidate.picked').innerText(),/测试同楼门店/)
      await tap(/地图会面点 .*示例1号/)
      assert.match(await p.locator('.candidate.picked').innerText(),/示例1号/)
      assert.deepEqual(await count(),[3,2,2])
      await shot('same-building')
      const doors = p.locator('.recommend-list .place-address')
      assert.deepEqual((await doors.allTextContents()).sort(),['测试东侧入口','测试西侧入口'].sort())
      await tap('区域对比')
      assert.deepEqual((await p.locator('.compare-item .place-address').allTextContents()).sort(),
        ['徐汇区 · 测试东侧入口','徐汇区 · 测试西侧入口'].sort())
      await tap('关闭')
      await p.locator('.recommend-list button').filter({hasText:'测试西侧入口'}).click()
      assert.match(await p.locator('.recommend-list button[aria-pressed=true]').innerText(),/测试西侧入口/)
      assert.deepEqual(await count(),[3,2,2])
      await search('上海 徐汇 模拟缺区')
      await tap(/模拟待核地址/)
      await p.getByText(/行政区不一致/).waitFor()
      assert.deepEqual(await count(), [4,3,3])
      assert.match(await p.locator('.recommend-list button[aria-pressed=true]').innerText(),/测试西侧入口/)
      await shot('missing-district')
      await p.clock.fastForward(7000)
      await p.getByText(/行政区不一致/).waitFor({state:'hidden'})
      await search('上海冲突')
      await p.getByText(/行政区不一致/).waitFor()
      assert.equal(await p.locator('h1').innerText(),'模速空间')
      await search('模拟故障')
      await p.getByText(/域名白名单/).waitFor()
      await search('模拟空地点')
      await p.getByText(/没有匹配/).waitFor()
      await search('无样本站')
      await p.getByRole('heading',{name:'无样本站',exact:true}).waitFor()
      assert.equal(await p.locator('.rating,.candidate,.amap-spot').count(),0)
      assert.match(await p.locator('.warning').first().innerText(),/暂无可核实/)
      assert.match(await p.locator('.recommendations').innerText(),/半径不同/)
      assert.equal(await p.locator('.pin[data-recommended]').count(),0)
      await tap('区域对比')
      assert.match(await p.getByRole('dialog').innerText(),/0 处按 1000 m 试访优先级排序/)
      assert.doesNotMatch(await p.getByRole('dialog').innerText(),/\d+ 分/)
      await tap('关闭')
      await search('深圳 南山区 测试园区')
      await p.getByRole('heading',{name:'测试园区',exact:true}).waitFor()
      assert.match(await p.locator('.intro').innerText(), /深圳市.*南山区/)
      assert.deepEqual(await p.evaluate(()=>fixture.last), ['深圳 南山区 测试园区','深圳',true])
      await tap('高德设置')
      await tap('清除配置')
      await p.locator('.diagram').waitFor()
      assert.equal(await p.locator('h1').innerText(),'模速空间')
      assert.equal(await p.evaluate(() => !!window._AMapSecurityConfig || JSON.stringify(localStorage).includes('placeholder-browser')),false)
      assert.deepEqual(errors,[])
      console.log(width, 'mock SDK only: multi-city, cancel, reselect, missing and invalid districts, domain error, cross-district and out-of-radius POIs excluded, empty result, map reload, AOI, marker sync, zoom, walk link, empty POIs and mixed radii, clear OK')
      await p.close()
    }
    // 自检入口不得改写已有选点，也不能在配置前请求外部脚本。
    const p = await b.newPage({viewport:{width:1280,height:760},locale:'zh-CN',
      permissions:['clipboard-read','clipboard-write']})
    const errors = []
    p.on('pageerror', e => errors.push(e.name))
    p.setDefaultTimeout(8000)
    let attempt = 0
    await p.route('**/*', r => {
      const u = new URL(r.request().url())
      if (u.origin === new URL(url).origin) return r.continue()
      if (u.origin !== 'https://webapi.amap.com' || u.pathname !== '/maps') {
        errors.push('unexpected origin')
        return r.abort()
      }
      attempt++
      if (attempt === 1) return r.abort()
      if (attempt === 2) return r.fulfill({ contentType:'text/javascript', body:`
        window.AMap = {
          plugin(names, done){done()}, Geocoder: class {},
          PlaceSearch: class {search(q,done){done('error',{infocode:10008,debug:'raw-private'})}}
        }
        window[new URL(document.currentScript.src).searchParams.get('callback')]()
      ` })
      if (attempt === 3) return r.fulfill({contentType:'text/javascript',body:`
        window.AMap = {plugin(names,done){done()}}
        window[new URL(document.currentScript.src).searchParams.get('callback')]()
      `})
      return r.fulfill({ contentType:'text/javascript',body:'window.testShortName=true;(' + mockSDK.toString() + ')()' })
    })
    const click = name => p.getByRole('button',{name,exact:typeof name === 'string'}).click()
    await p.goto(url)
    await click('杭州')
    await p.getByRole('heading',{name:'梦想小镇'}).waitFor()
    // 仅改变地址片段不会重载页面。设置入口不应挤掉未填写完的走访草稿。
    await click('了解行业')
    await click('记下见闻')
    const draft = p.getByRole('dialog').locator('textarea').first()
    await draft.fill('测试中未保存的见闻')
    await p.goto(url + '#amap')
    await p.waitForTimeout(150)
    assert.equal(await draft.inputValue(), '测试中未保存的见闻')
    assert.equal(await p.getByRole('dialog').count(), 1)
    assert.equal(await p.getByLabel('首查地点').count(), 0)
    await click('关闭')
    await p.goto(url + '#map')
    await p.goto(url + '#amap')
    await p.getByLabel('首查地点').waitFor()
    assert.equal(await p.getByLabel('首查地点').inputValue(), '上海 徐汇 模速空间')
    assert.equal(attempt,0)
    await click('关闭')
    assert.equal(await p.locator('h1').innerText(),'梦想小镇')
    await p.reload()
    await p.getByRole('dialog').waitFor()
    assert.equal(await p.getByLabel('首查地点').inputValue(), '上海 徐汇 模速空间')
    assert.equal(attempt,0)
    await p.getByLabel('Web 端 Key').fill('placeholder-browser-test')
    await p.getByLabel(/安全密钥 securityJsCode/).fill('placeholder-browser-code')
    await click('应用配置')
    for (const reason of [/脚本加载失败.*无法判断密钥/, /同一条配置/, /插件加载失败/]) {
      await click('重连高德')
      await click('复制检测结果')
      const text = await p.evaluate(()=>navigator.clipboard.readText())
      assert.match(text,reason)
      assert.doesNotMatch(text,/placeholder|raw-private|模速空间|127\.0\.0\.1|https:|徐汇/)
      assert.equal(await p.evaluate(()=>!!window._AMapSecurityConfig),false)
      await click('重新连接高德')
    }
    await p.locator('.place-options').waitFor()
    assert.equal(attempt,4)
    assert.match(await p.getByRole('dialog').innerText(),/同城用地标名补查/)
    assert.deepEqual(await p.evaluate(()=>fixture.last),['模速空间','上海',true])
    assert.deepEqual(await p.evaluate(()=>fixture.counts),[2,0,0])
    await click(/测试东侧入口/)
    await p.getByText(/高德周边检索/).first().waitFor()
    await click('高德设置')
    await click('复制检测结果')
    const report = await p.evaluate(()=>navigator.clipboard.readText())
    assert.match(report,/500 米内 5 个可用样本/)
    assert.doesNotMatch(report,/模速空间|测试东侧入口|模拟地址|121\.001|placeholder/)
    await click('清除配置')
    await p.getByRole('heading',{name:'梦想小镇'}).waitFor()
    assert.equal(await p.evaluate(()=>JSON.stringify(localStorage).includes('placeholder-browser')),false)
    assert.deepEqual(errors,[])
    console.log('Mock SDK only: opt-in Shanghai, blocked script, missing plugin, pairing diagnostic, safe copy, short-name confirmation, original Hangzhou restored OK')
  } finally { await b.close() }
})()
