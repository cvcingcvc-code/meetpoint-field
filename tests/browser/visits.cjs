// 只在隔离浏览器里写入虚构的见闻，按真实入口操作，禁止访问外部网络。
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const url = process.env.MEETPOINT_URL || 'http://127.0.0.1:5173/'
assert.equal(new URL(url).hostname,'127.0.0.1')

;(async () => {
  const browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium', args:['--disable-webgl'],
  })
  try {
    for (const width of [1366, 390, 320]) {
      const mobile = width < 600
      const p = await browser.newPage({ locale:'zh-CN', viewport:{width, height:width === 320 ? 568 : mobile ? 844 : 768},
        hasTouch:mobile, isMobile:mobile })
      p.setDefaultTimeout(9000)
      const errors = []
      p.on('pageerror', e => errors.push(e.name))
      await p.route('**/*', r => {
        if (new URL(r.request().url()).origin === new URL(url).origin) return r.continue()
        errors.push('unexpected network')
        return r.abort()
      })
      await p.clock.setFixedTime(new Date(2026,11,26,14,45))
      const dialog = p.getByRole('dialog')
      const btn = (name, root=p) => root.getByRole('button',{name,exact:typeof name==='string'})
      const press = loc => mobile ? loc.tap() : loc.click()
      const click = (name, root) => press(btn(name,root))
      const review = p.locator('.visit-review')
      const other = p.locator('.other-visits')
      const route = p.getByRole('region',{name:'怎么开口'})
      const records = () => p.evaluate(()=>JSON.parse(localStorage.getItem('field.visits')))
      const finding = '团队在做样机前，先排练了接待过程。'
      const example = '跟进人早就定好了，麻烦的是重复录入。'
      const action = '再找两组做法不同的团队，核对录入的步骤。'
      await p.goto(url)
      await click('上海')
      await p.getByRole('heading',{name:'模速空间',exact:true}).waitFor()
      await press(p.locator('.evidence summary'))
      assert.match(await p.locator('.evidence').innerText(), /创业团队会客区/)
      await click(/创业团队会客区/,p.locator('.candidates'))
      await click('怎么开口')
      await click('改为不带产品',route)
      await click('了解行业',route)
      await click('打开见面提词卡',route)
      assert.equal(await dialog.locator('.trial-reveal').count(),0)
      await click('记下见闻',dialog)
      await dialog.locator('textarea').first().fill(finding)
      await click('保存到今日足迹',dialog)
      assert.ok((await review.innerText()).includes(finding))
      assert.equal(await other.count(),0)
      await click('回到这一站',review)
      await click('选择产品',route)
      await click(/FlowPilot/,dialog)
      await click('验证产品',route)
      await click('打开见面提词卡',route)
      assert.match(await dialog.locator('.cue').nth(1).innerText(), /最近一次.*路演/)
      assert.equal(await p.locator('.trial-box').count(),0)
      await click('对方已同意，开始 30 秒体验',dialog)
      await click('试着把回访改到周四',dialog)
      await click('结束体验',dialog)
      assert.equal((await records()).length,1)
      await click('记下见闻',dialog)
      await dialog.locator('select').selectOption('反例')
      await dialog.locator('textarea').first().fill(example)
      await dialog.getByLabel(/下一步/).fill(action)
      const tried = dialog.getByRole('checkbox')
      assert.equal(await tried.isChecked(),false)
      await tried.check()
      await click('保存到今日足迹',dialog)
      const text = await review.innerText()
      assert.ok(text.includes(example) && text.includes(action))
      assert.match(text,/反例成立的条件/)
      await p.waitForFunction(() => {
        const note = document.querySelector('.field-fact').getBoundingClientRect()
        const next = document.querySelector('.field-next').getBoundingClientRect()
        return note.top >= document.querySelector('.top').getBoundingClientRect().bottom &&
          next.bottom <= document.querySelector('.panel-foot').getBoundingClientRect().top
      })
      assert.equal(await p.locator('.stats').count(),0)
      assert.equal((await p.locator('aside').innerText()).includes(finding),false)
      await p.screenshot({path:'visits-review-'+width+'.png'})
      await click('生成区域日报')
      const report = await dialog.locator('pre').innerText()
      assert.ok(report.includes(example) && report.includes(action) && !report.includes(finding))
      await click('关闭',dialog)
      await p.reload()
      await click(/今日足迹/)
      await press(other.locator('summary'))
      await click(/不带产品.*演示记录/,other)
      assert.ok((await review.innerText()).includes(finding))
      assert.equal((await p.locator('aside').innerText()).includes(example),false)
      await press(other.locator('summary'))
      await click(/FlowPilot.*演示记录/,other)
      assert.ok((await review.innerText()).includes(example))
      await click('回到这一站',review)
      assert.equal(await btn('验证产品',route).getAttribute('aria-pressed'),'true')
      assert.match(await p.locator('.candidate.picked').innerText(),/创业团队会客区/)
      await click(/^记下见闻.*1 次已记/,p.locator('.panel-foot'))
      await dialog.locator('select').selectOption('明确拒绝')
      await dialog.locator('textarea').first().fill('对方不愿继续。')
      await dialog.getByLabel(/下一步/).fill('测试历史备注')
      await click('保存到今日足迹',dialog)
      assert.match(await review.innerText(),/不再跟进/)
      assert.doesNotMatch(await review.innerText(),/测试历史备注|我的下一步/)
      assert.match(await p.locator('aside').innerText(),/原备注（不安排联系）/)
      assert.deepEqual((await records()).map(v=>[v.productId,v.goal,v.feedback,v.tried]),[
        ['', '了解行业', '新发现', undefined], ['flowpilot','验证产品','反例',true],
        ['flowpilot','验证产品','明确拒绝',undefined],
      ])
      assert.equal(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.visit-review,.other-visits,.panel-foot')]
        .some(e=>e.scrollWidth>e.clientWidth+2)),false)
      assert.deepEqual(errors,[])
      console.log(width,'Shanghai demo: two visits, consent, original feedback, source isolation, reopen, decline OK')
      await p.close()
    }
  } finally { await browser.close() }
})()
