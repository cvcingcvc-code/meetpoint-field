import assert from 'node:assert/strict'
import test from 'node:test'
import { featuredPlace as place, products } from '../src/data.ts'
import { initialHypothesis, validationFor, applyQuestion } from '../src/validation.ts'
import { buildReport, summarize, filterVisits } from '../src/visits.ts'
import { buildWeeklyReport, summarizeWeek } from '../src/weekly.ts'
import { meetingGuide } from '../src/strategy.ts'
import { readArchive } from '../src/localData.ts'
import { planKey, readPlan, addStop, makeStop } from '../src/planning.ts'
import { playDialogue, dialogueScript } from '../src/conversation.ts'
import { buildStrategy } from '../src/strategy.ts'

const flow=products[0]
const original = { text:'创业团队容易忘记跟进客户。', origin:'我的判断' }
const item={
  id:'one', time:'10:13:10', date:'2026-12-27', purpose:'conversation', goal:'验证产品',
  productId:flow.id, productName:flow.name,source:'demo',placeId:place.id,spotName:'测试点',
  areaName:place.name,city:'上海',district:'徐汇区',x:0,y:0,lng:0,lat:0,
  question:'最近一次路演后，您是怎么回访的？', opening:'愿意聊一下吗？', hypothesis:original,
  feedback:'反例',note:'负责人早已分好，麻烦的是多处重复录入。',next:'比较两种录入方式。',
}

test('出发前保留档案假设或用户目标，没有产品不代填，档案的痛点不塞进提问',()=>{
  assert.equal(initialHypothesis(undefined,place),undefined)
  assert.deepEqual(initialHypothesis(flow,place,'  上次怎么交接？ '),{text:'上次怎么交接？',origin:'今日目标'})
  const seed=initialHypothesis(flow,place)
  assert.match(seed.text,/创业团队.*忘记.*跟进客户/)
  assert.equal(seed.origin,'档案推测')
  assert.doesNotMatch(meetingGuide(place,'验证产品',flow).followUp,/忘记/)
  assert.equal(initialHypothesis({...flow,id:'custom-x',pain:'账实核对费时'},place).text,'账实核对费时')
})

test('手动反例给出新的可检验问题，建议不抄原声，预演和现场仍须征得同意',()=>{
  const before=structuredClone(item)
  const result=validationFor(item,[item])
  assert.equal(result.against.length,1)
  assert.equal(result.support.length,0)
  assert.equal(result.valid,1)
  assert.match(result.finding,/反例/)
  assert.match(result.unknown,/录入/)
  assert.match(result.check.person,/实际.*录入.*业务/)
  assert.match(result.check.question,/最近一次录入客户信息.*工具.*切换/)
  assert.match(result.check.hypothesis,/重复录入/)
  assert.doesNotMatch(JSON.stringify(result.check),/负责人早已分好|多处重复|比较两种/)
  assert.match(result.experiment,/虚构.*周四/)
  const base=meetingGuide(place,'验证产品',flow)
  const revised=applyQuestion(base,result.check)
  assert.equal(revised.followUp,result.check.question)
  assert.match(revised.opening,/录入|登记/)
  assert.match(revised.example,/周四.*重复/)
  assert.notDeepEqual(base,revised)
  const script=dialogueScript(buildStrategy(place,flow),flow,revised)
  assert.equal(playDialogue(script,['recent','offer','trial']).example,undefined)
  assert.match(playDialogue(script,['recent']).messages.at(-1).text,/录入/)
  assert.equal(applyQuestion(meetingGuide(place,'了解行业',flow),result.check).example,undefined)
  assert.deepEqual(item,before)
})

test('按标签分类，原话和关键词不能代判立场。拒绝、没空、场地受限不生成新问题',()=>{
  for(const feedback of ['明确拒绝','当下没空','场地受限']){
    const row={...item,feedback}
    assert.equal(validationFor(row,[row]),undefined)
  }
  const neutral={...item,feedback:'新发现',note:'不代表反例，听到了支持假设和重复录入的说法'}
  const result=validationFor(neutral,[neutral])
  assert.deepEqual([result.support.length,result.against.length],[0,0])
  assert.doesNotMatch(result.check.question,/录入/)
  assert.equal(validationFor({...item,note:'    '},[item]),undefined)
  assert.equal(validationFor({...item,productId:'',productName:''},[item]),undefined)
  const missing={...item,hypothesis:undefined}
  const old=validationFor(missing,[missing])
  assert.match(old.finding,/没有保存|未记录/)
  assert.equal(old.valid,1)
  assert.equal(missing.hypothesis,undefined)
})

test('有支持又有反例时都展示，同假设同选点按有效手记去重，不合并其他产品和真实记录',()=>{
  const yes={...item,id:'two',feedback:'支持假设',note:'确有一条回访被遗忘'}
  const mixed=[item,yes,{...yes},{...yes,id:'other',productId:'voicebox'},
    {...yes,id:'real',source:'amap'},{...yes,id:'far',placeId:'other'},
    {...yes,id:'different',hypothesis:{...original,text:'不同判断'}},
    {...yes,id:'busy',feedback:'当下没空'},{...yes,id:'blank',note:' '}]
  const result=validationFor(item,mixed)
  assert.equal(result.valid,2)
  assert.deepEqual(result.support,[yes])
  assert.deepEqual(result.against,[item])
  assert.match(result.finding,/支持.*反例|反例.*支持/)
  assert.equal(summarize([yes,item]).leads,0)
  assert.equal(summarize([yes,item]).conversations,2)
  const after=validationFor(yes,[yes])
  assert.equal(after.against.length,0)
  assert.match(after.finding,/支持/)
  assert.doesNotMatch(after.finding,/已证实|已成立|市场普遍/)
})

test('走访计划带回问题，不覆盖原目标和站点。旧档案保留，损坏的新字段不会被写回',()=>{
  const key=planKey(item.date,item.productId,item.source)
  const check=validationFor(item,[item]).check
  const prior=addStop({goal:{target:3,question:'另一个目标'},stops:[]},makeStop(place,'创业团队会客区','下午'))
  const read=plan=>readArchive('field.plans',{},()=>JSON.stringify({[key]:plan}))
  const newPlan={...prior,check}
  for(const plan of [prior,newPlan]){
    assert.equal(read(plan).protected,false)
    assert.deepEqual(readPlan(read(plan).value[key],'demo'),plan)
  }
  const damaged={...newPlan,check:{question:42}}
  assert.equal(read(damaged).protected,true)
  assert.equal(readPlan(damaged,'demo').check,undefined)
  const old={...item,id:'legacy',hypothesis:undefined}
  const data=readArchive('field.visits',[],()=>JSON.stringify([item,old,{...item,id:'bad',hypothesis:{text:4}}]))
  assert.ok(data.protected)
  assert.deepEqual(data.value.map(r=>r.id),['one','legacy'])
})

test('日报与近七天按窗口统计，假设和下一问按文本导出，不上传或虚构历史原话',()=>{
  const hypothesis={...original,text:'访谈假设\n# 标题 [地址](https://example.invalid)'}
  const active={...item,hypothesis}
  const prev={...active,id:'prev',date:'2026-12-26',feedback:'支持假设',note:'测试支持记录'}
  const records=[active,prev,{...prev,id:'old',date:'2026-12-20'},{...prev,id:'real',source:'amap',note:'不要混入'}]
  const day=buildReport(filterVisits(records,active.date,active.productId,active.source))
  const week=buildWeeklyReport(summarizeWeek(records,active.date,active.productId,active.source))
  assert.match(day,/有效手记 1 条/)
  assert.match(week,/有效手记 2 条/)
  for(const result of [day,week]){
    assert.match(result,/原假设.*访谈假设/)
    assert.match(result,/本地建议.*录入客户信息/)
    assert.doesNotMatch(result,/\n# 标题|\[地址\]\(|不要混入|推广触达|线索率/)
  }
})

test('自建产品复盘沿用当时的任务类型，盘点、带教、客户交接和内容改稿各有对应的下一问',()=>{
  const examples=[
    ['inventory',/盘点|复点|库存|货架/],['onboarding',/上岗|带教|新员工|新人/],
    ['followup',/回访|接手|客户/],['creation',/口播|定稿|改稿|文案/],
  ]
  const visits=examples.map(([workKind],i)=>({...item,id:String(i),productId:'same-product',workKind,
    feedback:'反例',note:'测试手记，不得把这段原声传给新提词。'}))
  for(const [i,[,match]] of examples.entries()) {
    const v=visits[i]
    const r=validationFor(v,visits)
    assert.equal(r.valid,1)
    assert.match(r.check.person,match)
    assert.match(r.check.question,match)
    assert.match(r.check.question,/最近一次|上次/)
    assert.match(r.experiment,match)
    assert.doesNotMatch(JSON.stringify(r.check),/测试手记|新提词/)
    const snap=readArchive('field.visits',[],()=>JSON.stringify([v]))
    assert.equal(snap.protected,false)
    assert.equal(snap.value[0].workKind,v.workKind)
  }
  const old={...item,productId:'same-product',id:'old'}
  assert.match(validationFor(old,[old]).check.question,/同类任务/)
  const broken=readArchive('field.visits',[],()=>JSON.stringify([...visits,{...old,workKind:{}}]))
  assert.equal(broken.protected,true)
  assert.equal(broken.value.length,4)
})

test('反例明确否认重复录入或只提及一般登记时，不把重复录入当作下个假设',()=>{
  for(const note of ['没有重复录入，录入一次就能同步。','无需在不同工具重填。','这次录入很快，慢在等审批。','一次录入就好，不必再填。','麻烦的并非重复录入，是等审批。','不是多处重复登记。','重复录入的问题已经解决了。']) {
    const v={...item,note}
    const result=validationFor(v,[v])
    assert.equal(result.against.length,1)
    assert.equal(result.check.approach,'general')
    assert.doesNotMatch(result.check.hypothesis,/重复录入/)
  }
})

test('改成不同的追问后，一起更新提词、复盘和预演情境，不让旧的录入假设冒充新问题',()=>{
  const base=meetingGuide(place,'验证产品',flow)
  const {check}=validationFor(item,[item])
  for (const question of ['最近一次开会，谁来分配跟进责任？','上一次接手回访前，您和同事怎样商定分工？']) {
    const revised=applyQuestion(base,{...check,question})
    assert.equal(revised.followUp,question)
    assert.equal(revised.check.approach,'general')
    assert.doesNotMatch(revised.opening+revised.recap+revised.example,/重复录入|重填|怎么登记/)
    assert.doesNotMatch(dialogueScript(buildStrategy(place,flow),flow,revised).scenario.issue,/日历里填/)
  }
  const relevant=applyQuestion(base,{...check,question:'上一次变更回访时间时，您在哪些工具中改过日期？'})
  assert.equal(relevant.check.approach,'entry')
  assert.match(relevant.opening,/录入|登记/)
  assert.doesNotMatch(relevant.example,/还有哪一步需要重复/)
  assert.equal(check.approach,'entry')
})
