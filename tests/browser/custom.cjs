// 通过正常表单新建档案，切换与刷新均使用独立浏览器，禁止联网。
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const url = process.env.MEETPOINT_URL || 'http://127.0.0.1:5173/'
assert.equal(new URL(url).hostname,'127.0.0.1')
const profiles = [
  ['清点','门店库存盘点','门店店长和理货员','账面库存与货架数量经常对不上','核对两行模拟库存'],
  ['启学','企业新员工培训','企业培训负责人和入职导师','不确定新人能否独立上岗','试做虚构的入职任务'],
]
;(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--disable-webgl']})
  try {
    for(const [width,height] of [[1280,720],[375,812],[320,568]]){
      const mobile=width<600
      const p=await browser.newPage({viewport:{width,height},locale:'zh-CN',isMobile:mobile,hasTouch:mobile})
      const errors=[]
      p.setDefaultTimeout(9500)
      p.on('pageerror',e=>errors.push(e.message))
      await p.route('**/*',r=>{
        if(new URL(r.request().url()).origin===new URL(url).origin) return r.continue()
        errors.push('external')
        return r.abort()
      })
      const modal=p.getByRole('dialog')
      const button=(name,root=p)=>root.getByRole('button',{name,exact:typeof name==='string'})
      const tap=(name,root)=>mobile?button(name,root).tap():button(name,root).click()
      const shot=async name=>{
        await p.waitForTimeout(160)
        assert.deepEqual(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('.brief,dialog[open],.opener,.trial-box,.modal-inside,.hypothesis')].filter(n=>n.scrollWidth>n.clientWidth+2).map(n=>n.className)),[])
        await p.screenshot({path:`custom-${name}-${width}.png`})
      }
      await p.goto(url)
      await p.locator('.opener').waitFor()
      for (const [index,profile] of profiles.entries()){
        const match=index ? /培训|带新人|上岗/ : /盘点|库存|货架/
        await tap('切换产品')
        await tap('新建我的产品',modal)
        assert.equal(await modal.locator('input').count(),5)
        for(let j=0;j<profile.length;j++) await modal.locator('input').nth(j).fill(profile[j])
        await tap('保存并选用',modal)
        await tap('怎么开口')
        for(const goal of ['了解行业','探讨合作','验证产品']){
          await tap(goal)
          assert.match(await p.locator('.opener > p').innerText(),match)
          assert.match(await p.locator('.opener .demo').innerText(),match)
          assert.doesNotMatch(await p.locator('.opener').innerText(),/账面库存与货架数量经常对不上|不确定新人/)
          if (goal !== '验证产品') {
            await tap('对话预演')
            await tap(/可以，您想了解/,modal)
            assert.match(await modal.innerText(),index?/导师/:/货架/)
            assert.equal(await modal.locator('.trial-box').count(),0)
            await tap('关闭',modal)
          }
        }
        await tap('对话预演')
        await tap(/可以，您想了解/,modal)
        assert.match(await modal.innerText(),index?/导师/:/货架/)
        await tap('现场提词卡',modal)
        assert.equal(await modal.getByText(profile[4],{exact:false}).count(),0)
        const bounds=await modal.evaluate(el=>{
          const footer=el.querySelector('.actions .primary').getBoundingClientRect()
          return el.getBoundingClientRect().bottom - footer.bottom
        })
        assert.ok(bounds>=5, '提词卡保存按钮被截断，底部留白 ' + bounds)
        await shot(index?'training':'inventory')
        assert.equal(await modal.locator('.work-trial').count(),0)
        await tap('对方已同意，开始 30 秒体验',modal)
        assert.ok((await modal.innerText()).includes(profile[4]))
        const exercise=modal.locator('.work-trial')
        assert.equal(await exercise.count(),1)
        assert.match(await modal.innerText(),/本地情境练习.*虚构/)
        if(index) {
          await tap(/直接结单/,exercise)
          assert.match(await exercise.innerText(),/信息.*不全|缺少/)
          await tap(/先核对资料/,exercise)
          assert.match(await exercise.innerText(),/核实.*再/)
        } else {
          await tap(/货架 A/,exercise)
          assert.match(await exercise.innerText(),/相符/)
          await tap(/货架 B/,exercise)
          assert.match(await exercise.innerText(),/少 2 件.*复点/)
        }
        const stop=button('结束体验',modal)
        assert.ok(await stop.evaluate(btn=>{
          const rect=btn.getBoundingClientRect()
          return rect.bottom <= window.innerHeight &&
            btn.contains(document.elementFromPoint(rect.left + rect.width/2,rect.top + rect.height/2))
        }), '结束体验应始终可操作')
        await shot(index?'training-trial':'inventory-trial')
        await tap('结束体验',modal)
        assert.equal(await modal.locator('.work-trial').count(),0)
        await tap('关闭',modal)
        await p.reload()
        await p.getByRole('heading',{name:'模速空间',exact:true}).waitFor()
        assert.match(await p.locator('.brief').innerText(),new RegExp(profile[0]))
        await tap('怎么开口')
        await tap('验证产品')
        assert.match(await p.locator('.opener .demo').innerText(),match)
      }
      await tap('切换产品')
      await tap(/清点.*门店库存盘点/,modal)
      await tap('验证产品')
      assert.match(await p.locator('.opener .demo').innerText(),/核对货架/)
      // 换产品时旧会面点不在新候选中。保留中心，给用户一个直接的选择入口。
      await tap(/街角咖啡店/,p.locator('.candidates'))
      await tap('切换产品')
      await tap(/FlowPilot/,modal)
      await tap('市场调研')
      assert.equal(await p.locator('.candidate.picked').count(),0)
      assert.match(await p.locator('.meet-here').innerText(),/选点中心/)
      assert.ok(await button('对话预演').isDisabled())
      await tap('怎么开口')
      await shot('reselect')
      await tap('选择会面点',p.locator('.opener'))
      assert.ok(await p.locator('.candidate > button').first().evaluate(e=>document.activeElement===e))
      assert.equal(await p.locator('.candidate.picked').count(),0)
      await tap(/创业团队会客区/,p.locator('.candidates'))
      await tap('打开见面提词卡')
      assert.match(await modal.innerText(),/创业团队会客区/)
      await tap('关闭',modal)
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('field.visits')).length),0)
      await tap('切换产品')
      await tap(/清点.*门店库存盘点/,modal)
      await tap('杭州')
      assert.equal(await p.locator('h1').innerText(),'湖滨商圈')
      await tap('切换产品')
      await tap(/启学.*企业新员工培训/,modal)
      assert.equal(await p.locator('.recommend-list button b').first().innerText(),'梦想小镇')
      assert.equal(await p.locator('h1').innerText(),'湖滨商圈')
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('field.visits')).length),0)
      // 上面的预演和虚构操作都不产生足迹。再主动录入一条标明来源的匿名测试反馈。
      await tap('上海')
      await tap('怎么开口')
      await tap('验证产品')
      await tap('记下见闻')
      await modal.locator('select').selectOption('反例')
      await modal.locator('textarea').first().fill('合成测试记录，导师只看了一次实际操作。')
      await tap('保存到今日足迹',modal)
      const check=p.locator('.validation-review').first()
      assert.match(await check.innerText(),/下一问.*上岗|下一问.*新人/)
      const [saved]=await p.evaluate(()=>JSON.parse(localStorage.getItem('field.visits')))
      assert.equal(saved.workKind,'onboarding')
      assert.equal(saved.tried, undefined)
      await tap('核对下一问',check)
      assert.match(await modal.getByLabel('下次请教谁').inputValue(),/带教|上岗/)
      assert.match(await modal.innerText(),/虚构.*新人/)
      await tap('带回开口卡',modal)
      assert.match(await p.locator('.opener').innerText(),/上岗|新人/)
      assert.doesNotMatch(await p.locator('.opener').innerText(),/合成测试记录|导师只看了一次/)
      assert.equal(await p.locator('.trial-box').count(),0)
      assert.deepEqual(errors,[])
      console.log(width, 'custom inventory & onboarding, 3 goals, consent, profiles after reload, recommendation by role, two local exercises, training counterexample and next question OK')
      await p.close()
    }
  } finally {await browser.close()}
})()
