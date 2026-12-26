const { chromium } = require('playwright')
const fs = require('node:fs/promises')
const assert = require('node:assert/strict')
const url = process.env.MEETPOINT_URL || 'http://127.0.0.1:5173/'
assert.equal(new URL(url).hostname,'127.0.0.1')
const visit = {
  id:'original', date:'2026-12-26', time:'08:00:00', x:0,y:0,lng:0,lat:0,city:'上海',district:'徐汇区',
  placeId:'sh-mosu',areaName:'模速空间',spotName:'旧演示点',productId:'flowpilot',productName:'FlowPilot',source:'demo',
  feedback:'新发现',purpose:'conversation',goal:'了解行业',opening:'',note:'旧见闻保留',next:'',
}

;(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--disable-webgl']})
  try{
    for (const damage of [false,true]) {
      const ctx=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'zh-CN'})
      const errors=[]
      await ctx.route('**/*',r=>{
        if(new URL(r.request().url()).origin===new URL(url).origin)return r.continue()
        errors.push('external'); return r.abort()
      })
      const open=async()=>{
        const p=await ctx.newPage()
        p.setDefaultTimeout(6800)
        p.on('pageerror',e=>errors.push(e.message))
        await p.clock.setFixedTime(new Date(2026,11,26,11,0))
        await p.goto(url)
        await p.locator('h1').waitFor()
        return p
      }
      const first=await open()
      const original=JSON.stringify(damage?[visit,null,{bad:true}]:[visit],null,2)
      await first.evaluate(({original,damage})=>{
        localStorage.setItem('field.visits',original)
        if (damage) {
          localStorage.setItem('field.notes',JSON.stringify({'flowpilot/sh-mosu':'选点笔记保留',bad:[]}))
          localStorage.setItem('field.products',JSON.stringify({active:'flowpilot',custom:[null]}))
        }
      },{original,damage})
      await first.reload()
      await first.locator('h1').waitFor()
      const raw=p=>p.evaluate(()=>localStorage.getItem('field.visits'))
      assert.equal(await raw(first),original)
      const click=async(p,name)=>p.getByRole('button',{name,exact:typeof name==='string'}).tap()
      const save=async(p,note,tag)=>{
        await click(p,'怎么开口')
        await click(p,'验证产品')
        await click(p,/记下见闻/)
        const d=p.getByRole('dialog')
        await d.locator('select').selectOption(tag)
        await d.locator('textarea').first().fill(note)
        await d.locator('textarea').last().fill('待核实分工')
        await click(p,'保存到今日足迹')
        await p.locator('.visit-review').waitFor()
      }
      if (!damage) {
        const second=await open()
        await save(second,'另一页写入','反例')
        assert.match(await second.locator('.visit-review').innerText(),/反例成立的条件/)
        await second.screenshot({path:'review-counterexample.png'})
        await second.close()
      } else {
        await first.getByRole('alert').waitFor()
        assert.match(await first.locator('aside').innerText(),/选点笔记保留/)
      }
      await save(first,'本页新增','明确拒绝')
      await first.getByRole('alert').waitFor()
      assert.match(await first.locator('.visit-review').innerText(),/不再跟进/)
      assert.match(await first.locator('aside').innerText(),/旧见闻保留/)
      assert.match(await first.locator('aside').innerText(),/原备注（不安排联系）/)
      await first.screenshot({path:'storage-'+(damage?'invalid':'multi-tab')+'.png'})
      const contents=await raw(first)
      if(damage)assert.equal(contents,original)
      else assert.deepEqual(JSON.parse(contents).map(v=>v.note),['旧见闻保留','另一页写入'])
      const [download]=await Promise.all([first.waitForEvent('download'),click(first,'下载本页可读记录')])
      const backup=JSON.parse(await fs.readFile(await download.path(),'utf8'))
      assert.deepEqual(Object.keys(backup).sort(),['field.demo','field.notes','field.plans','field.products','field.visits'])
      assert.deepEqual(backup['field.visits'].map(v=>v.note),['旧见闻保留','本页新增'])
      assert.equal(await raw(first),contents)
      assert.deepEqual(errors,[])
      console.log(damage?'partial corruption':'competing tabs','original retained, readable entries, local debrief, in-memory backup OK')
      await ctx.close()
    }
    for (const kind of ['quota','blocked']) {
      const ctx=await b.newContext({viewport:{width:1280,height:720},locale:'zh-CN'})
      const p=await ctx.newPage()
      const errors=[]
      p.on('pageerror',e=>errors.push(e.name))
      await p.route('**/*',r=>{
        if(new URL(r.request().url()).origin===new URL(url).origin)return r.continue()
        errors.push('external')
        return r.abort()
      })
      p.setDefaultTimeout(9500)
      await p.clock.setFixedTime(new Date(2026,11,26,11,0))
      await p.addInitScript(({kind,visit})=>{
        localStorage.setItem('field.visits',JSON.stringify([visit]))
        // 只模拟浏览器的存储限制，不改变被测应用或系统存储权限。
        if(kind==='blocked'){
          Object.defineProperty(window,'localStorage',{get(){throw new DOMException('denied','SecurityError')}})
        }else{
          Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')}
        }
      },{kind,visit})
      await p.goto(url)
      const click=name=>p.getByRole('button',{name,exact:typeof name==='string'}).click()
      await p.getByRole('alert').waitFor()
      await click('怎么开口')
      await click('验证产品')
      await click(/记下见闻/)
      const d=p.getByRole('dialog')
      await d.locator('select').selectOption('反例')
      await d.locator('textarea').first().fill('测试记录 · 负责人已确定，仍需重复录入')
      await click('保存到今日足迹')
      await p.locator('.visit-review').waitFor()
      assert.match(await p.getByRole('alert').innerText(),/不可写.*临时/)
      assert.match(await p.locator('.visit-review').innerText(),/录入客户信息/)
      await click('核对下一问')
      await click('带回开口卡')
      assert.match(await p.locator('.opener').innerText(),/录入客户信息/)
      assert.match(await p.getByRole('alert').innerText(),/临时/)
      const [download]=await Promise.all([p.waitForEvent('download'),click('下载本页可读记录')])
      const backup=JSON.parse(await fs.readFile(await download.path(),'utf8'))
      assert.deepEqual(Object.keys(backup).sort(),['field.demo','field.notes','field.plans','field.products','field.visits'])
      assert.equal(backup['field.visits'].length,kind==='quota'?2:1)
      assert.match(backup['field.visits'].at(-1).note,/重复录入/)
      assert.match(Object.values(backup['field.plans'])[0].check.question,/录入客户信息/)
      if(kind==='quota') {
        const original=await p.evaluate(()=>JSON.parse(localStorage.getItem('field.visits')))
        assert.deepEqual(original,[visit])
      }
      assert.deepEqual(errors,[])
      await p.screenshot({path:'storage-'+kind+'.png'})
      console.log(kind,'simulated browser restriction, new question and visit preserved in readable export, no false persistence OK')
      await ctx.close()
    }
  }finally{await b.close()}
})()
