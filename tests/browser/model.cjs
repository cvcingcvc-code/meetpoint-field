const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const url = process.env.MEETPOINT_URL || 'http://127.0.0.1:5173/'
assert.equal(new URL(url).hostname,'127.0.0.1')
;(async()=>{
  const b=await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--disable-webgl'] })
  try{
    const p=await b.newPage({viewport:{width:390,height:844},locale:'zh-CN',isMobile:true,hasTouch:true})
    const errors=[], requests=[]
    p.setDefaultTimeout(6500)
    p.on('pageerror',e=>errors.push(e.message))
    let state='ok'
    let release
    const held = new Promise(resolve => { release=resolve })
    await p.route('**/*',async r=>{
      const req=r.request(),u=new URL(req.url())
      if(u.origin===new URL(url).origin)return r.continue()
      if(u.href!=='https://model.example.invalid/v1/chat/completions') {
        errors.push(u.hostname)
        return r.abort()
      }
      if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:{
        'access-control-allow-origin':'*','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'POST'}})
      const payload=req.postDataJSON()
      const input=JSON.parse(payload.messages[1].content)
      requests.push(input)
      if(state==='timeout') {
        await held
        return r.abort().catch(()=>{})
      }
      const generated={
        opening:'您现在方便聊聊上次怎么交接任务吗？',
        next:state==='bad'?'这里每天有三百人经过':'可以再请教一个细节吗？',
        demo:'试着改一下虚构样例中的日期。',
        micro:input.micro.map(({index})=>({index,action:'先问是否方便。'})).reverse(),
        score:500, people:'编造的销售人员', peak:'编造的营业时间',
      }
      return r.fulfill({status:state==='error'?503:200,
        headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{content:JSON.stringify(generated)}}]}})
    })
    const click=async (name,root=p)=>root.getByRole('button',{name,exact:typeof name==='string'}).tap()
    const dialog=p.getByRole('dialog')
    const source=p.locator('.intro .source')
    const fallback=()=>p.getByText(/模型不可用，已用本地推断/).waitFor()
    await p.goto(url)
    await click('验证产品')
    await click('记下见闻')
    await dialog.locator('textarea').first().fill('联系 demo @ example.invalid')
    await dialog.getByText(/请先匿名化/).waitFor()
    await dialog.locator('textarea').first().fill('只存在本页的模拟现场记录')
    assert.equal(await dialog.getByText(/请先匿名化/).count(),0)
    await click('保存到今日足迹')
    await click('继续选点')
    await click('推广体验')
    await click('连接高德')
    await dialog.locator('.model-settings summary').click()
    await p.getByLabel(/Chat Completions 接口地址/).fill('https://model.example.invalid/v1')
    await p.getByLabel('模型名称').fill('local-test')
    await p.getByLabel('API Key',{exact:true}).fill('browser-fake-config')
    await click('应用配置')
    await p.getByText(/模型提词 · 本地评分/).waitFor()
    assert.match(await p.locator('.rating').innerText(),/91/)
    assert.match(await p.locator('.opener').innerText(),/上次怎么交接/)
    assert.doesNotMatch(await p.locator('body').textContent(),/编造的|虚构样例中的日期/)
    assert.equal(requests.length,1)
    await click(/今日足迹/)
    await click('切换产品')
    await click(/StudyBuddy/,dialog)
    await p.waitForTimeout(800)
    assert.equal(requests.length,1,'仅浏览足迹不应发送另一产品的档案')
    await click('切换产品')
    await click(/FlowPilot/,dialog)
    await click('继续选点')
    await p.getByText(/模型提词 · 本地评分/).waitFor()
    assert.equal(requests.length,2)

    await click('打开见面提词卡')
    await click('对方已同意，开始 30 秒体验')
    assert.match(await dialog.innerText(),/虚构样例中的日期/)
    await click('关闭')
    state='bad'
    await click('杭州')
    await fallback()
    assert.doesNotMatch(await p.locator('body').textContent(),/三百人/)
    state='error'
    await click('北京')
    await fallback()
    assert.match(await source.innerText(),/本地推断/)
    assert.equal(requests.length,4)
    await click('了解行业')
    await click('探讨合作')
    await p.waitForTimeout(450)
    assert.equal(requests.length,4)
    state='timeout'
    await click('推广体验')
    await p.getByText(/模型生成中/).waitFor()
    await p.getByText(/模型不可用，已用本地推断/).waitFor({timeout:18500})
    release()
    assert.equal(requests.length,5)
    assert.match(await p.locator('.opener').innerText(),/方便/)
    await click('切换产品')
    await click('新建我的产品')
    const fields=['隐私测试档案','核对任务','运营团队','测试街 8 号','核对示例']
    for (const [index,value] of fields.entries()) await dialog.locator('input').nth(index).fill(value)
    await click('保存并选用')
    await p.getByText(/档案含位置或敏感线索/).waitFor()
    await p.waitForTimeout(700)
    assert.equal(requests.length,5)
    await p.screenshot({path:'model-local-only.png'})
    assert.doesNotMatch(JSON.stringify(requests),/模拟现场记录|模速空间|徐汇|梦想小镇|望京|地址|经度|纬度|browser-fake|场外公共会面区|spotName|placeId/)
    assert.doesNotMatch(await p.evaluate(()=>JSON.stringify(localStorage)),/browser-fake|model.example|local-test/)
    await p.reload()
    assert.match(await source.innerText(),/本地推断/)
    await p.waitForTimeout(500)
    assert.equal(requests.length,5)
    assert.deepEqual(errors,[])
    console.log('Mock model only: grounded score, local locations and feedback, gated trial, invalid claim, timeout and HTTP error fallback, daily bypass, private profile kept local, reload clears config OK')
  } finally { await b.close() }
})()
