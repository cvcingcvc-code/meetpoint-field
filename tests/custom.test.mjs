import test from 'node:test'
import assert from 'node:assert/strict'
import { featuredPlace, places, products } from '../src/data.ts'
import { buildStrategy, interview, meetingGuide } from '../src/strategy.ts'
import { dialogueScript, playDialogue } from '../src/conversation.ts'

const cases = [
  ['清点','门店库存盘点','门店店长和理货员','账面库存与货架数量经常对不上','核对两行模拟库存',/盘点|库存|货架/],
  ['启学','帮企业完成新员工培训','企业培训负责人和入职导师','不确定能否独立上岗','用一个虚构岗位试做入职任务',/培训|带新|新人|入职/],
  ['小记','记录每次客户跟进','销售和运营','总是漏掉回访','修改样例客户的下次回访时间',/回访|客户|跟进/],
  ['放映机','短视频内容创作','品牌内容团队','改稿花的时间太长','用虚构文案改一版开头',/视频|创作|内容|稿件|文案/],
  ['蓝藻晴雨表','池塘溶氧巡检','水产养殖员','夜间巡检容易漏掉异常','在虚构记录上标一处读数',/池塘|溶氧|巡检/],
].map(([name,tagline,audience,pain,hook,match],i)=>({
  product:{name,tagline,audience,pain,hook,id:'custom-'+i,color:'#335588'},match,
}))
const hub=featuredPlace
const goals=['了解行业','验证产品','探讨合作']

for(const {product,match} of cases){
  test(product.tagline+'在三个目的、推广与调研中都能问具体经历，不复述假定痛点',()=>{
    const card=buildStrategy(hub,product)
    const original=structuredClone(product)
    const survey=interview(hub,product,card)
    const guides=goals.map(goal=>meetingGuide(hub,goal,product,card))
    assert.equal(new Set(guides.map(g=>g.opening)).size,3)
    assert.equal(new Set(guides.map(g=>g.followUp)).size,3)
    assert.match(card.opening,match)
    assert.match(card.people,new RegExp(product.audience))
    assert.match(survey.question,match)
    assert.match(survey.opening,/最近一次/)
    assert.ok(![card.opening,survey.opening,survey.followUp].join(' ').includes(product.pain))
    for (const g of guides) {
      assert.match(g.opening,match)
      assert.match(g.opening,/方便|有空/)
      assert.match(g.followUp,/最近一次|上一次|上次/)
      assert.match(g.followUp,match)
      assert.match(g.recap,/记下/)
      assert.equal(g.opening.split('？').length,2)
      assert.equal(g.followUp.split('？').length,2)
      assert.ok(g.opening.length<=65 && g.followUp.length<=85)
      assert.doesNotMatch([g.opening,g.followUp].join(''),/您也遇到|加微信|扫码|购买|买单|免费体验|保证|提高效率|是不是/)
      assert.ok(![g.opening,g.followUp].join('').includes(product.pain))
      if(g.goal==='验证产品') assert.ok(g.example.includes(product.hook))
      else assert.equal(g.example,undefined)
    }
    assert.deepEqual(product,original)
  })
}

test('相同名称不同任务，开场、追问、提词、模拟回答和试用动作均有实质差异',()=>{
  const scripts=cases.map(({product})=>{
    const p={...product,name:'一件事'}
    const card=buildStrategy(hub,p)
    const guide=meetingGuide(hub,'验证产品',p,card)
    const script=dialogueScript(card,p,guide)
    assert.equal(playDialogue(script,['stop','trial']).example,undefined)
    return script
  })
  for (const key of ['opening','recent','trial']) assert.equal(new Set(scripts.map(s=>s[key])).size,cases.length)
  assert.equal(new Set(scripts.map(s=>s.scenario.issue)).size, cases.length)
  assert.match(scripts[0].scenario.enough,/盘点|表格|货架/)
  assert.match(scripts[1].scenario.enough,/培训|导师|带教/)
})

test('会面地点影响提问时机，不能从附近有咖啡厅推断受访人一定是店员',()=>{
  const p=cases[0].product
  const card=buildStrategy(hub,p)
  const a=meetingGuide(hub,'验证产品',p,card,{name:'创业团队会客区'})
  const b=meetingGuide(hub,'验证产品',p,card,{name:'街角咖啡店'})
  assert.notEqual(a.opening,b.opening)
  assert.match(b.opening,/不忙|空下来|方便/)
  assert.doesNotMatch(b.opening,/你们店|您是店长/)
  const different=places.find(site=>site.id==='sh-expo')
  assert.notEqual(a.opening,meetingGuide(different,'验证产品',p).opening)
  assert.equal(meetingGuide({...hub,rawPois:[]},'验证产品',p).example,undefined)
})

test('信息不足或档案里写入营销指令时，保留中性问题，不向对方泄露个人字段',()=>{
  const unsafe={...products[0],id:'custom-unsafe',name:'测试助手',audience:'客户',tagline:'保证成交！扫码加微信？',
    pain:'客户不愿留电话',hook:'使用真实名单联系 13800000000'}
  const card=buildStrategy(hub,unsafe)
  const guide=meetingGuide(hub,'验证产品',unsafe,card)
  assert.match(guide.followUp,/最近一次/)
  assert.doesNotMatch([guide.opening,guide.followUp,guide.example,card.demo,card.question].join(''),/保证|扫码|加微信|真实名单|13800000000/)
})

test('体验只在档案动作与本地虚构情境一致时启用，陌生行业和模型改写不能冒充自建产品',async()=>{
  const { workKind, trialTask }=await import('../src/business.ts')
  for(const [i,kind] of ['inventory','onboarding','followup','creation',undefined].entries()){
    const p=cases[i].product
    assert.equal(workKind(p),kind)
    const demo=buildStrategy(hub,p).demo
    assert.equal(trialTask(p,demo),i<2 ? kind : undefined)
    assert.equal(trialTask(p,'模型示例，请对方体验别的任务。'),undefined)
  }
  assert.equal(workKind(products[0]),undefined)
  const different={...cases[0].product,hook:'导出慢销商品月报'}
  assert.equal(trialTask(different,buildStrategy(hub,different).demo),undefined)
  const bad={...cases[0].product,hook:'扫码上传真实库存盘点单'}
  assert.equal(trialTask(bad,buildStrategy(hub,bad).demo),undefined)
})

test('用途中夹带的地址和体验动作中拆分的号码不得进入来访者看到的样例', async () => {
  const { customDemo, trialTask } = await import('../src/business.ts')
  const profile = { ...cases[0].product, tagline:'测试街 8 号', hook:'核对货架数量并致电 １３８ ００００ ００００' }
  const demo = customDemo(profile)
  assert.doesNotMatch(demo,/致电|１３８/)
  assert.equal(trialTask(profile,demo),undefined)
})

test('自建档案了解行业、探讨合作时沿用业务情境演练，仍然不主动提供体验',()=>{
  for (const goal of ['了解行业','探讨合作']) {
    const examples=cases.map(({product})=>{
      const card=buildStrategy(hub,product)
      const guide=meetingGuide(hub,goal,product,card)
      const script=dialogueScript(card,product,guide)
      assert.equal(script.trial,undefined)
      const branch=playDialogue(script,['recent','issue','probe','detail'])
      assert.ok(!branch.options.some(item=>item.to==='offer'))
      assert.equal(branch.options.some(item=>item.to==='cooperate'),goal==='探讨合作')
      return script.scenario
    })
    assert.match(examples[0].issue,/盘点|货架/)
    assert.match(examples[1].issue,/带教|新人|培训/)
    assert.equal(new Set(examples.map(row=>row.issue)).size,cases.length)
  }
})
