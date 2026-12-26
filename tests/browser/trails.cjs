// 使用合成足迹检查密集打卡和跨城切换，保留所有原始记录，禁止外网请求。
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const url=process.env.MEETPOINT_URL||'http://127.0.0.1:5173/'
assert.equal(new URL(url).hostname,'127.0.0.1')
;(async()=>{
  const {places}=await import('../../src/data.ts')
  const rows=Array.from({length:19},(_,i)=>{
    const id=i===1?'hz-tech':i===3||i===9?'sh-tech':i===7?'sh-mosu':'sh-expo'
    const {name,source,city,district,x,y,lng,lat}=places.find(place=>place.id===id)
    return {id:'fixture-'+i,date:'2026-12-27',time:'09:'+String(10+i)+':00',placeId:id,
      productId:'flowpilot',productName:'FlowPilot',areaName:name,spotName:name+'测试点',
      source,city,district,x,y,lng,lat,purpose:'conversation',goal:'了解行业',opening:'',note:'合成测试手记 '+i,
      next:'',feedback:'新发现'}
  })
  for(const mode of ['2d','3d']) {
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
      args:[mode==='2d'?'--disable-webgl':'--enable-unsafe-swiftshader']})
    try {
      const sizes=mode==='3d'?[[320,568]]:[[320,568],[1366,768]]
      for(const [width,height] of sizes){
        const p=await browser.newPage({viewport:{width,height},locale:'zh-CN',isMobile:width<600,hasTouch:width<600,timeZoneId:'Asia/Shanghai'})
        p.setDefaultTimeout(15000)
        const errors=[]
        p.on('pageerror',e=>errors.push(e.name))
        await p.route('**/*',r=>{
          if(new URL(r.request().url()).origin===new URL(url).origin)return r.continue()
          errors.push('unexpected network')
          return r.abort()
        })
        await p.clock.setFixedTime(new Date('2026-12-27T11:45:00+08:00'))
        await p.addInitScript(rows=>localStorage.setItem('field.visits',JSON.stringify(rows)),rows)
        await p.goto(url)
        if(mode==='3d') await p.locator('.city3d-stem[x2]').first().waitFor({state:'attached'})
        const daily=p.getByRole('button',{name:/今日足迹/})
        if(width<600)await daily.tap()
        else await daily.click()
        await p.locator('.visit-review').first().waitFor()
        await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}))
        await p.waitForTimeout(360)
        await p.screenshot({path:'trail-'+mode+'-'+width+'.png'})
        const markers=p.locator('.number,.pin3d > span')
        const hidden=await markers.evaluateAll(items=>{
          const map=document.querySelector('.map').getBoundingClientRect()
          return items.filter(el=>{
            const r=el.getBoundingClientRect()
            return r.left<map.left || r.right>map.right || r.top<map.top || r.bottom>map.bottom
          }).map(item=>item.innerText)
        })
        assert.deepEqual(hidden,[],'足迹编号不能越出地图')
        assert.equal(await markers.count(),3)
        const labels=await markers.allInnerTexts()
        assert.ok(labels.includes('15次') && labels.includes('4 · 10') && labels.includes('8'))
        if(mode==='2d'){
          const points=await p.locator('svg.trail polyline').getAttribute('points')
          assert.equal(points.trim().split(' ').length,18)
        }
        assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('field.visits'))),rows)
        await p.locator('.cities').getByRole('button',{name:/杭州/}).click()
        await p.getByRole('heading',{name:'梦想小镇',exact:true}).waitFor()
        if(mode==='3d') await p.locator('.city3d-stem[x2]').first().waitFor({state:'attached'})
        await p.waitForTimeout(250)
        const pins=p.locator('.diagram .pin,.pin3d')
        assert.equal(await pins.count(),4)
        const overlap=await pins.evaluateAll(buttons=>{
          const controls=document.querySelector('.map-tools').getBoundingClientRect()
          return buttons.filter(node=>node.getBoundingClientRect().top<controls.bottom-1).map(n=>n.textContent)
        })
        assert.deepEqual(overlap,[],'上排地图标记不能被工具栏遮住')
        await p.screenshot({path:'trail-hangzhou-'+mode+'-'+width+'.png'})
        await daily.click()
        await p.waitForFunction(()=>document.querySelectorAll('.number,.pin3d > span').length===1)
        assert.deepEqual(await markers.allInnerTexts(),['2'])
        assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('field.visits'))),rows)
        assert.deepEqual(errors,[])
        await p.close()
        console.log(mode,width,'19 synthetic entries, 18 in current city, compacted labels retain order, raw data intact')
      }
    } finally{await browser.close()}
  }
})()
