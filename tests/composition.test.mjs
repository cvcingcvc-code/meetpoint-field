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
