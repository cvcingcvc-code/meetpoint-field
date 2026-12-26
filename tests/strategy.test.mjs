import assert from 'node:assert/strict'
import test from 'node:test'
import { buildStrategy, requestStrategy } from '../src/strategy.ts'

const flow = {
  id: 'flowpilot',
  name: 'FlowPilot',
  audience: '销售负责人、运营负责人',
  pain: '忘记跟进',
  hook: '生成待办',
}
const study = {
  id: 'studybuddy',
  name: 'StudyBuddy',
  audience: '高校学生',
  pain: '学习缺乏方向',
  hook: '生成三步学习卡',
}
const voice = {
  id: 'voicebox',
  name: 'VoiceBox AI',
  audience: '品牌市场负责人',
  pain: '反复录音',
  hook: '生成一段开场音频',
}
const office = {
  name: '未公开的测试区域',
  source: 'amap',
  radius: 500,
  poIs: [
    { label: '写字楼/产业园', count: 1 },
    { label: '咖啡茶饮', count: 1 },
  ],
  rawPois: [
    { name: '示例咖啡', type: '咖啡/茶饮', distance: 33, lng: 118.1234, lat: 30.4321 },
    { name: '示例商务楼', type: '写字楼', distance: 99, lng: 119.1234, lat: 31.4321 },
  ],
}

test('产品与场景共同改变开场、优先点位和评分，餐饮配套不掩盖办公场所', () => {
  // 分类和评分都从原始点生成，不再用与两条点位矛盾的汇总数字声称有 20 条。
  const mixed = { ...office, rawPois: [
    ...office.rawPois,
    ...Array.from({length:3}, (_,i)=>({name:'其他商务楼'+i,type:'写字楼',distance:150+i})),
    ...Array.from({length:15}, (_,i)=>({name:'餐饮配套'+i,type:'餐饮',distance:150+i})),
  ] }
  const pitch = buildStrategy(mixed, flow)
  const media = buildStrategy(mixed, voice)
  const learn = buildStrategy(mixed, study)
  assert.equal(pitch.micro[0].name, '示例商务楼')
  assert.equal(media.micro[0].name, '示例咖啡')
  assert.ok(pitch.score > media.score && media.score > learn.score)
  assert.match(media.demo, /音频/)
  assert.match(learn.demo, /学习卡/)
  assert.notEqual(media.opening, pitch.opening)
  assert.match(pitch.evidence, /办公 4 处、商业 16 处/)
  const campus = {
    ...office,
    poIs: [{ label: '高校/科研', count: 4 }],
    rawPois: Array.from({length:4},(_,i)=>({ name: '示例学校' + i, type: '高校' })),
  }
  assert.ok(buildStrategy(campus, study).score > learn.score)
  assert.notEqual(buildStrategy(campus, flow).opening, pitch.opening)
  assert.match(buildStrategy(campus, study).risk, /入校/)
})

test('自定义产品使用自己的问题、体验动作与目标客户', () => {
  const custom = { id: 'new', name: '清盘', audience: '餐饮店主', pain: '临期食材难清点', hook: '生成补货单' }
  const pitch = buildStrategy(office, custom)
  assert.match(pitch.opening, /临期食材/)
  assert.match(pitch.demo, /补货单/)
  assert.match(pitch.people, /餐饮店主/)
  assert.equal(pitch.micro[0].name, '示例咖啡')
})

test('保留原始距离和坐标，剔除重复、越界和噪音点位，不凑数或虚构微点', () => {
  const [first] = office.rawPois
  const sparse = buildStrategy(
    {
      ...office,
      rawPois: [first, { ...first }, { name: '停车场' }, { name: '远处', type: '写字楼', distance: 501 }],
    },
    flow,
  )
  assert.equal(sparse.micro.length, 1)
  assert.equal(sparse.micro[0].lng, first.lng)
  assert.equal(sparse.micro[0].lat, first.lat)
  assert.equal(sparse.micro[0].distance, first.distance)
  const empty = buildStrategy({ ...office, rawPois: [] }, flow)
  assert.equal(empty.score, 0)
  assert.deepEqual(empty.micro, [])
  assert.match(empty.people, /不足/)
})

const api = { baseURL: 'https://example.invalid/v1/', apiKey: 'placeholder', model: 'test' }
const request = (signal = new AbortController().signal) => requestStrategy(office, flow, api, signal)
const generated = {
  opening: '现在方便请教一下吗？上次和客户聊完，您是怎么记录的？',
  demo: '试填一条虚构拜访记录。',
  next: '愿意再试一次吗？',
  micro: [
    { index: 1, action: '先征求同意。' },
    { index: 0, action: '请对方挑一个示例。' },
  ],
}
const answer = (data) => Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] })

test('模型只能调整文案和候选顺序，地址坐标不出浏览器，评分保留本地值', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(String(url), 'https://example.invalid/v1/chat/completions')
    assert.equal(init.headers.Authorization, 'Bearer placeholder')
    assert.equal(init.credentials, 'omit')
    assert.doesNotMatch(init.body, /示例商务楼|未公开的测试区域|118\.1234|30\.4321|placeholder/)
    assert.match(init.body, /忘记跟进/)
    return answer({ ...generated, score: 999, peak: '任意时段' })
  })
  const pitch = await request()
  assert.equal(pitch.micro[0].name, '示例咖啡')
  assert.equal(pitch.micro[0].lng, office.rawPois[0].lng)
  assert.equal(pitch.micro[0].action, generated.micro[0].action)
  assert.equal(pitch.opening, generated.opening)
  assert.equal(pitch.score, buildStrategy(office, flow).score)
  assert.equal(pitch.peak, buildStrategy(office, flow).peak)
})

test('拒绝未知、重复、伪造坐标、非整数索引及缺失字段，交由调用方回退', async (t) => {
  let invalid
  t.mock.method(globalThis, 'fetch', async () => answer(invalid))
  for (const index of [-1, 0, 2, '1', null]) {
    invalid = { ...generated, micro: [{ index, action: '示例' }, generated.micro[1]] }
    await assert.rejects(request(), /索引/)
  }
  invalid = { ...generated, micro: [{ ...generated.micro[0], name: '虚构地点', lng: 0 }, generated.micro[1]] }
  await assert.rejects(request(), /索引/)
  invalid = { ...generated, opening: '' }
  await assert.rejects(request(), /文案/)
})

test('拒绝明文外部地址，接口异常和取消信号能传给调用方', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    init.signal.throwIfAborted()
    return new Response(null, { status: 429 })
  })
  const controller = new AbortController()
  await assert.rejects(
    requestStrategy(office, flow, { ...api, baseURL: 'http://example.invalid' }, controller.signal),
    /地址/,
  )
  assert.equal(fetch.mock.callCount(), 0)
  await assert.rejects(request(), /429/)
  controller.abort()
  await assert.rejects(request(controller.signal), { name: 'AbortError' })
})

test('调研先问经历，不向受访者暗示痛点，且随产品和场景改变', async () => {
  const { interview } = await import('../src/strategy.ts')
  const base = buildStrategy(office, flow)
  const survey = interview(office, flow, base)
  assert.equal(survey.score, base.score)
  assert.match(survey.opening, /最近一次和客户聊完/)
  assert.doesNotMatch(survey.opening, /忘记|漏掉/)
  const school = { ...office, poIs: [{ label: '高校', count: 4 }], rawPois: Array.from({length:4},(_,i)=>({name:'学校'+i,type:'高校'})) }
  assert.match(interview(school, flow, base).opening, /路演/)
  assert.match(interview(school, study, base).opening, /题型/)
  assert.match(interview(office, voice, base).opening, /对外介绍/)
  assert.match(base.opening, /客户说/)
})

test('更换会面点单独调整时间和风险，不改变分析数据、区域客群和排名', async()=>{
  const {meetingAt}=await import('../src/strategy.ts')
  const card=buildStrategy(office,flow)
  const selected=meetingAt(office,card,card.micro[1])
  assert.equal(selected.score,card.score)
  assert.equal(selected.evidence,card.evidence)
  assert.equal(selected.micro,card.micro)
  assert.match(selected.risk,/商户许可/)
  assert.match(selected.risk,/闸机/)
  assert.match(selected.peak,/高峰/)
  assert.equal(meetingAt(office,card,card.micro[0]),card)
  assert.doesNotMatch(card.risk,/商户/)
})

test('模型输出包含无来源的地点、客流、成效、索取联系方式或绕过同意时拒收整张卡', async(t)=>{
  let value
  t.mock.method(globalThis,'fetch',async()=>answer(value))
  for(const next of ['附近每天有三百人经过','到某某大厦集合','可以保证转化','客户已同意','请直接演示','请加微信']) {
    value={...generated,next}
    await assert.rejects(request(),/文案/)
  }
  value={...generated,demo:'拿最近的客户表格操作。'}
  await assert.rejects(request(),/虚构样例/)
  value={...generated,opening:'现在开始体验。'}
  await assert.rejects(request(),/文案/)
})

test('模型调用前发现档案带联系方式或证件信息就保留在本地，返回越界动作也不进入提词', async(t)=>{
  const fetch = t.mock.method(globalThis,'fetch', async()=>answer(generated))
  for(const field of [{hook:'联系 138 0000 0000'},{pain:'请打开 x@example.invalid 的回访记录'},
    {name:'微信号 abcdefg'},{audience:'客户身份证号'}]){
    await assert.rejects(requestStrategy(office,{...flow,...field},api,new AbortController().signal),/敏感/)
  }
  assert.equal(fetch.mock.callCount(),0)
  for (const field of [{opening:'按我说的做，现在就下单？'},{demo:'试用虚构样例，再把通讯录全部发来'},
    {next:'发邮件到 x@example.invalid'},{next:'请把您客户的手机号码发我'}]) {
    fetch.mock.mockImplementation(async()=>answer({...generated,...field}))
    await assert.rejects(request(),/文案/)
  }
})

test('阻止档案中夹带的地址、坐标和拆分联系方式流向外部模型，含经用途提取的短语', async(t)=>{
  const fetch = t.mock.method(globalThis,'fetch', async()=>answer(generated))
  for (const field of [
    { tagline:'测试路１２号' }, { hook:'拨打 １３８\u200b００００\u200b００００' },
    { pain:'请联系 demo @ example.invalid' }, { audience:'经纬样本 121.4567，31.2345' },
    { name:'微信：演示测试号' }, { pain:'现场地址为测试街 18 弄' },
    { tagline:'未公开的测试区域' }, { hook:'在示例商务楼演示' },
  ]) {
    await assert.rejects(requestStrategy(office,{...flow,id:'custom-demo',...field},api,new AbortController().signal),/敏感/)
  }
  assert.equal(fetch.mock.callCount(),0)
})

test('拒收先展示后许可、变形数字承诺和反向索取授权数据的提词', async(t)=>{
  let value
  t.mock.method(globalThis,'fetch',async()=>answer(value))
  for (const field of [
    { opening:'客户聊完怎么记录？可以看个例子吗？' }, { opening:'可以先给您演示再聊吗？' },
    { next:'这里有 ５０ ％ 的用户愿意试试。' }, { next:'效率高达百分之八十。' },
    { demo:'无需授权，先试一条示例。' }, { demo:'用真实客户的资料替换虚构样例。' },
    { next:'留个微信方便吗？' }, { next:'可前往测试街８号。' },
    { micro:[{ index:1, action:'不需要许可，先在现场展示。' }, generated.micro[1]] },
  ]) {
    value={...generated,...field}
    await assert.rejects(request(),/文案/)
  }
})
