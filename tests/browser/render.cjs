const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const url = process.env.MEETPOINT_URL || 'http://127.0.0.1:5173/'
assert.equal(new URL(url).hostname,'127.0.0.1')
const origin = new URL(url).origin
;(async()=>{
  for(const mode of ['no-webgl','unavailable','normal']) {
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      args:[mode==='no-webgl'?'--disable-webgl':'--enable-unsafe-swiftshader']})
    try {
      const p=await browser.newPage({locale:'zh-CN',viewport:{width:320,height:568},isMobile:true,hasTouch:true})
      const errors=[],three=[]
      p.on('pageerror',e=>errors.push(e.message))
      p.setDefaultTimeout(12000)
      await p.route('**/*',r=>{
        const u=new URL(r.request().url())
        if(u.origin!==origin){errors.push(u.hostname); return r.abort()}
        if(/\/(City3D[^/]*\.(tsx|js)|three[^/]*\.js)$/.test(u.pathname)) {
          three.push(u.pathname)
          if(mode==='unavailable')return r.abort()
        }
        return r.continue()
      })
      await p.goto(url)
      const btn=name=>p.getByRole('button',{name,exact:true})
      await p.getByRole('heading',{name:'模速空间',exact:true}).waitFor()
      if(mode==='normal') {
        await p.locator('.city3d-stem[x2]').first().waitFor({state:'attached'})
        assert.ok(three.length)
        const overlaps = await p.evaluate(()=>{
          const boxes=[...document.querySelectorAll('.pin3d,.city3d-controls,.map-caption,.map-tools')].map(el=>el.getBoundingClientRect())
          return boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.min(a.right,b.right)>Math.max(a.left,b.left)+1 &&
            Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1))
        })
        assert.equal(overlaps,false)
        await p.screenshot({path:'render-3d-320.png'})
        await btn('切换到 2D').tap()
      } else {
        await p.getByText('模拟数据 · 2D 示意图',{exact:true}).waitFor()
        assert.equal(await p.locator('.city3d').count(),0)
        if(mode==='no-webgl')assert.deepEqual(three,[])
        else assert.ok(three.length)
      }
      await p.locator('.diagram').waitFor()
      await p.locator('.map').getByRole('button',{name:/张江科学城/}).tap()
      await p.getByRole('heading',{name:'张江科学城',exact:true}).waitFor()
      assert.deepEqual(errors,[])
      console.log(mode,'3D requests',three.length,'2D site selection OK')
    } finally {await browser.close()}
  }
})()
