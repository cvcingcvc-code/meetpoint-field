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
    for(const [width,height] of [[1280,720],[375,812]]){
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
        await tap('对方已同意，开始 30 秒体验',modal)
        assert.ok((await modal.innerText()).includes(profile[4]))
        await tap('结束体验',modal)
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
      await tap('杭州')
      assert.equal(await p.locator('h1').innerText(),'湖滨商圈')
      await tap('切换产品')
      await tap(/启学.*企业新员工培训/,modal)
      assert.equal(await p.locator('.recommend-list button b').first().innerText(),'梦想小镇')
      assert.equal(await p.locator('h1').innerText(),'湖滨商圈')
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('field.visits')).length),0)
      assert.deepEqual(errors,[])
      console.log(width, 'custom inventory & onboarding, 3 goals, consent, profiles after reload, recommendation by role OK')
      await p.close()
    }
  } finally {await browser.close()}
})()
