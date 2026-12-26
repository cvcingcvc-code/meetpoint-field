import assert from 'node:assert/strict'
import test from 'node:test'
import { featuredPlace, places, products } from '../src/data.ts'
import { recommendPlaces } from '../src/recommend.ts'
import { classify } from '../src/spatial.ts'
import { buildStrategy, explainPlace, rankProducts } from '../src/strategy.ts'

const [flow, study, voice] = products
function sample(groups, options = {}) {
  const rawPois = Object.entries(groups).flatMap(([type,n]) =>
    Array.from({length:n}, (_,i) => ({ type, name:'测试' + type + (i+1), distance:30 + i * 7 })))
  return { ...featuredPlace, name:'测试区域', id:'area', rawPois, poIs:classify(rawPois), ...options }
}

test('回归：9 个商场加 1 栋写字楼，仍优先试访门店，保留两类依据且分差不超过一个样本的影响', () => {
  const shops = sample({商场:9})
  const mixed = sample({商场:9, 写字楼:1})
  const before = buildStrategy(shops,voice)
  const after = buildStrategy(mixed,voice)
  assert.ok(after.score >= before.score - 6 && after.score < before.score,
    '商场 → 商场加办公 ' + before.score + ' → ' + after.score)
  assert.match(after.evidence, /商业 9 处.*办公 1 处/)
  assert.match(after.people, /门店/)
  assert.equal(explainPlace(mixed,voice).direct,true)
  assert.ok(after.score > buildStrategy(mixed, flow).score)
  assert.ok(after.micro.every(p=>p.name.includes('商场')))
  assert.equal(rankProducts(mixed,products)[0].card.score,after.score)
  assert.equal(recommendPlaces(mixed,[shops],voice).best.card.score,after.score)
})

test('同一地点交换商业与办公比例，评分平滑变化，等量样本按目标客群选择会面点', () => {
  const series = Array.from({length:11},(_,i)=>sample({商场:i,办公:10-i}))
  const scores = series.map(p=>buildStrategy(p,voice).score)
  assert.ok(scores.every((s,i)=>!i || (s>scores[i-1] && s-scores[i-1]<=16)),scores.join('/'))
  assert.ok(series.every((p,i)=>buildStrategy(p,flow).score===scores[10-i]))
  for (const [product,marker] of [[voice,/商场/],[flow,/办公/]]) {
    const card = buildStrategy(series[5], product)
    assert.match(card.micro[0].name,marker)
    assert.equal(card.score,buildStrategy({...series[5],rawPois:[...series[5].rawPois].reverse()},product).score)
  }
})

test('场所与角色一起看，门店运营和企业内训分别匹配零售、办公，不把内训算作高校', () => {
  const inventory = { ...flow, id:'store',name:'清点',tagline:'门店库存盘点', audience:'门店运营和店长', pain:'盘点耗时',hook:'核对货架' }
  const training = { ...study, id:'train',name:'培训',tagline:'企业员工培训', audience:'人力资源与企业培训负责人',pain:'入职考核',hook:'试做入职题' }
  const store = sample({商场:5})
  const office = sample({办公:5})
  const school = sample({高校:5})
  assert.ok(buildStrategy(store,inventory).score > buildStrategy(office,inventory).score)
  assert.ok(buildStrategy(office,training).score > buildStrategy(school,training).score)
  assert.ok(buildStrategy(school,study).score > buildStrategy(office,study).score)
})

test('排名只限同城同源同半径且区划可用，不能让外圈更多的样本抢走首位', () => {
  const here = sample({办公:3},{source:'amap',districtVerified:true})
  const near = sample({办公:4},{...{id:'near',source:'amap',districtVerified:true},city:'上海市'})
  const far = sample({办公:10},{id:'far',source:'amap',radius:1000,districtVerified:true})
  const invalid = {...far,id:'unverified',radius:500,districtVerified:false}
  const options = [near, far, invalid, {...near,id:'gz',city:'广州'}, ...places]
  const ranked = recommendPlaces(here,options,flow)
  assert.equal(ranked.best.place.id,'near')
  assert.deepEqual(ranked.rows.map(r=>r.place.id).sort(),['area','far','near','unverified'])
  assert.deepEqual(ranked.rows.filter(r=>r.rank).map(r=>r.place.id),['near','area'])
  assert.equal(ranked.mixedRadius,true)
  assert.equal(ranked.tied,false)
  assert.equal(recommendPlaces(far,[near,here],flow).best.place.id,'far')
})

test('同分明确并列，少量、未知、损坏和无关证据不冒充推荐，无产品无试访排名', () => {
  const ok=sample({办公:4})
  const same=recommendPlaces(ok,[{...ok,id:'another'}],flow)
  assert.equal(same.tied,true)
  assert.deepEqual(same.rows.map(r=>r.rank),[1,1])
  for (const poor of [sample({办公:1}),sample({未知:8}),sample({其他:6,办公:2}),sample({办公:3},{radius:0})]) {
    assert.equal(recommendPlaces(poor,[],flow).best,undefined)
    assert.match(explainPlace(poor,flow).reason,/不足|待核实|不参与/)
  }
  assert.equal(recommendPlaces(sample({高校:8}),[],voice).best,undefined)
  assert.equal(recommendPlaces(ok,[ok]).best,undefined)
  assert.equal(buildStrategy(ok).score,0)
})

test('分类依据来自可用的去重样本，说明、加总、未确认条件和推翻条件都可回查',()=>{
  const source=sample({办公:4,咖啡:3})
  const bad={...source,poIs:[{label:'高校科研',count:90}],
    rawPois:[...source.rawPois,source.rawPois[1],{type:'高校',name:'越界',distance:501}]}
  const result=explainPlace(bad,flow)
  assert.equal(buildStrategy(bad,flow).score,buildStrategy(source,flow).score)
  assert.equal(result.points.length,7)
  assert.equal(result.fit + result.support + result.options,buildStrategy(bad,flow).score)
  assert.match(result.reason,/4 处办公/)
  assert.match(result.limit,/核实|确认/)
  assert.match(result.counter,/若|如果/)
  assert.match(result.detail,/4.*办公|办公.*4/)
  assert.doesNotMatch(result.detail,/越界|高校/)
})

test('高德查询必须明确核实区划，缺字段或周边请求失败的残余样本保留查看但不参排',()=>{
  const healthy=sample({办公:5},{source:'amap',districtVerified:true})
  const incomplete=[
    {...healthy,id:'no-flag',districtVerified:undefined},
    {...healthy,id:'partial',nearbyFailed:true},
    {...healthy,id:'empty',district:'   '},
    {...healthy,id:'city',city:''},
  ]
  for(const point of incomplete){
    const facts=explainPlace(point,flow)
    assert.equal(facts.supported,false,point.id)
    assert.equal(facts.direct,false)
    assert.equal(facts.points.length,5)
    assert.match(facts.reason,/核实|不参与|暂缓/)
    assert.equal(recommendPlaces(point,[point],flow).best,undefined)
  }
})

test('混合片区的相邻办公样本能改变请教对象，但少量样本不能冒充片区主场景',async()=>{
  const {interview,meetingGuide}=await import('../src/strategy.ts')
  const mixed=sample({商场:9,办公:2})
  const scene=explainPlace(mixed,flow)
  const pitch=buildStrategy(mixed,flow)
  assert.equal(scene.scene,'商业')
  assert.equal(scene.direct,false)
  assert.match(scene.reason,/办公/)
  assert.match(pitch.micro[0].name,/办公/)
  assert.match(pitch.people,/负责客户跟进的销售或运营同事/)
  assert.doesNotMatch(pitch.people,/店长/)
  assert.doesNotMatch(interview(mixed,flow,pitch).question,/店里|顾客/)
  assert.doesNotMatch(meetingGuide(mixed,'验证产品',flow,pitch,pitch.micro[0]).followUp,/店里|顾客/)
  assert.match(scene.brief,/办公|核实/)
  assert.match(scene.counter,/经办人|条件/)
  const reverse=sample({办公:7,商场:2})
  assert.match(buildStrategy(reverse,voice).people,/门店/)
  assert.match(explainPlace(reverse,voice).brief,/商业|门店/)
})

test('只有配套餐饮、仅用途推测或无产品，首页提示不能把客群、客流和成交说成已确认',()=>{
  const tea=sample({咖啡:12})
  const weak=explainPlace(tea,voice)
  assert.ok(!weak.direct)
  assert.match(weak.reason,/配套|核实/)
  assert.doesNotMatch(weak.brief,/已确认|有顾客|可获客/)
  const byTask=explainPlace(featuredPlace,{...flow,audience:'不确定',tagline:'协助客户跟进'})
  assert.ok(byTask.byTask)
  assert.match(byTask.brief,/推测|待核实/)
  const walk=explainPlace(featuredPlace)
  assert.doesNotMatch(walk.brief,/匹配|客户|\d+ 分/)
  assert.match(walk.brief,/办公/)
  const seen=explainPlace(featuredPlace,flow)
  assert.match(seen.brief,/5 处办公.*销售/)
  assert.ok(seen.brief.length<19)
})

test('一个档案有多个对象时，先展示有场所依据的角色，不把第一项强行带到所有地点',()=>{
  const profile={...voice,id:'multi',audience:'高校教师、门店店长、企业销售负责人'}
  const placesToTry=[
    [sample({商场:5}),/门店店长/,/高校教师|企业销售/],
    [sample({高校:5}),/高校教师/,/门店店长|企业销售/],
    [sample({办公:5}),/企业销售负责人/,/高校教师|门店店长/],
    [sample({会展:5}),/企业销售负责人/,/高校教师|门店店长/],
  ]
  for(const [place,target,unrelated] of placesToTry) {
    const facts=explainPlace(place,profile)
    for(const text of [facts.brief, facts.reason, buildStrategy(place,profile).people]) {
      assert.match(text,target)
      assert.doesNotMatch(text,unrelated)
    }
    assert.equal(facts.score,95)
  }
  const fair=explainPlace(places.find(p=>p.id==='sh-expo'),voice)
  assert.match(fair.brief,/品牌内容/)
  assert.doesNotMatch(fair.brief,/门店店主/)
})

test('根据实际类别核对每一项权重和角色，不能把配套茶饮说成销售团队出现的依据',()=>{
  const test=sample({办公:5,咖啡:2,其他:1})
  const facts=explainPlace(test,flow)
  assert.equal(facts.samples.length,3)
  assert.deepEqual(facts.samples.map(g=>[g.label,g.hit,g.count,g.weight]),[
    ['办公园区',true,5,25],['咖啡茶饮',false,2,2],['其他',false,1,5],
  ])
  assert.equal(facts.samples.flatMap(g=>g.names).length,8)
  assert.equal(facts.samples.reduce((n,g)=>n+g.weight,0),facts.total)
  assert.equal(facts.samples.filter(g=>g.hit).reduce((n,g)=>n+g.weight,0),facts.matched)
  assert.equal(explainPlace(test).samples.some(g=>g.hit),false)
})

test('同为培训和员工，档案明确工作地点时优先对应真实业务场景',()=>{
  const school=sample({高校:6})
  const store=sample({商场:6})
  const office=sample({办公:6})
  const trainer={...study,id:'custom-enterprise',tagline:'企业员工培训',name:'学堂',audience:'培训老师',hook:'试做入职题'}
  const inventory={...voice,id:'custom-retail',tagline:'门店库存盘点',name:'货架',audience:'门店员工',hook:'复核盘点表'}
  assert.equal(explainPlace(office,trainer).direct,true)
  assert.equal(explainPlace(school,trainer).eligible,false)
  assert.equal(explainPlace(store,inventory).direct,true)
  assert.equal(explainPlace(office,inventory).eligible,false)
  assert.equal(explainPlace(school,study).direct,true)
  assert.equal(explainPlace(office,study).eligible,false)
})
