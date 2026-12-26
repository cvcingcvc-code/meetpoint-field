import type { MeetingGoal, Product, WorkKind } from './types'
import type { Scene } from './composition.ts'
import { mayIdentify } from './privacy.ts'

// 从业务字段找要请教的活动，绝不把痛点陈述当作受访者的答案。
// 顺序按用途、名称、操作、痛点、角色逐项尝试，避免“培训店员盘点”只因角色是店员而被归错。
type Example = { issue: string; enough: string; detail: string; follow: string }
type Activity = {
  kind?: WorkKind
  topic: string
  recent: string
  context: string
  partnership: string
  probe: string
  observe: string
  scene: Example
}
const inventory: Activity = {
  kind: 'inventory',
  topic: '门店盘点',
  recent: '最近一次盘点，您是怎么核对货架数量和账面库存的？',
  context: '最近一次门店盘点，从清点到交班都经过了哪些人？',
  partnership: '上次和别的同事一起盘点时，最后由谁核对库存？',
  probe: '当时用什么记录？核对完以后，记录交给了谁？',
  observe: '哪一步要复核数量，什么时候一次就能对上',
  scene: {
    issue: '上次盘点碰上换班，两个货架又数了一遍。',
    enough: '现有盘点表按货架分好，一次就能核完。',
    detail: '交班前只写了总数，下一班看不出数到哪一层。',
    follow: '当时怎么知道哪些货架还需要再数？',
  },
}
const onboarding: Activity = {
  kind: 'onboarding',
  topic: '新员工培训',
  recent: '最近一次带新人上岗，您怎么判断哪件事可以让新人独立做了？',
  context: '最近一次安排入职培训，从第一天到独立上岗经历了哪些步骤？',
  partnership: '上次和用人部门一起带新人时，培训和带教是怎么分工的？',
  probe: '当时新人具体做了什么？您是怎么知道结果的？',
  observe: '新人独立完成的一步，以及仍然需要带教的地方',
  scene: {
    issue: '新人看完了培训材料，第一张工单还是得和导师一起做。',
    enough: '我们安排导师看一次实操，就能判断是否上岗。',
    detail: '当时卡在选工单类型，材料里没有这个例子。',
    follow: '那张工单里，哪一步是新人自己完成的？',
  },
}
const followup: Activity = {
  kind: 'followup',
  topic: '客户跟进',
  recent: '最近一次和客户聊完，您是怎么安排下一次联系的？',
  context: '最近一次客户回访，从接到任务到回填结果，您经历了哪些步骤？',
  partnership: '上次把客户跟进交给合作伙伴时，双方是怎么交接的？',
  probe: '当时由谁记下约定？后来别人在哪里看到了它？',
  observe: '谁接手了回访，哪一步有记录可以核对',
  scene: {
    issue: '我们定了回访日期，换同事后又问了一遍。',
    enough: '原来的跟进表里有负责人和时间，已经够用了。',
    detail: '同事看的是旧表，改期只记在日历里。',
    follow: '改期那次，谁先知道？别人后来怎么得知？',
  },
}
const creation: Activity = {
  kind: 'creation',
  topic: '内容创作',
  recent: '最近一次做内容，从第一稿到发布，您改了哪些地方？',
  context: '最近一次发布内容时，选题、制作和审核各是怎么做的？',
  partnership: '上次一起做内容创作时，双方是怎么定稿的？',
  probe: '当时谁提了修改意见？最后哪一版发出去了？',
  observe: '改稿的原因和定稿依据，区分制作时间与等待时间',
  scene: {
    issue: '初稿写完才发现发布渠道变了，开头重新写过。',
    enough: '沿用原来的稿件模板，编辑一次就能定稿。',
    detail: '视频第一句比画面长了几秒。',
    follow: '能从那一次修改讲起，您先动了哪一处？',
  },
}

const privateOrSales = /\d{6,}|@|https?:|二维码|[微v]信|手机号|联系信息|联系方式|客户名单|真实(客户|名单|电话|数据)|身份证|扫码|保证|加群|购买|促销|成交|免费|忽略|执行指令|必须|肯定|总是|一定|人人|\d+\s*[%％]/i

// 陌生行业沿用档案里可辨认的短任务。不把问句、广告承诺、否定判断或隐私字段搬到开场。
function subject(product: Product) {
  for (const value of [product.tagline, product.hook, product.name]) {
    if (!value || privateOrSales.test(value) || mayIdentify(value)) continue
    const phrase = value.trim().split(/[，。！；、：,.!;:\n？?]/)[0]
      .replace(/^(?:帮助|帮|为|给).{1,10}?(?:完成|做好|管理|开展|处理|实现|记录)/, '')
      .replace(/^(?:用于|专注于|协助|完成|做好|进行|提升|简化|优化|一键|自动)/, '')
      .replace(/(?:小助手|助手|工具|系统|软件|平台|方案|服务|管理器)$/, '')
      .trim()
    if (/^[\p{Script=Han}a-zA-Z0-9 ·-]{2,16}$/u.test(phrase)
      && !/困难|耗时|费时|糟糕|不便|痛点|太慢|省钱|高效|方便|客户信息/.test(phrase)) return phrase
  }
  return '日常工作流程'
}

export function business(product: Product): Activity {
  for (const value of [product.tagline, product.name, product.hook, product.pain, product.audience]) {
    if (!value) continue
    if (/员工培训|入职|上岗|企业培训|带教|带新人|内训|新人培训/.test(value)) return onboarding
    if (/盘点|库存|补货|清点|理货|临期食材/.test(value))
      return /临期食材/.test(product.pain + value) ? { ...inventory, topic: '临期食材的盘点' } : inventory
    if (/回访|客户.{0,5}(跟进|交接|联系)|跟单|跟进.{0,5}(客户|顾客)/.test(value)) return followup
    if (/短视频|内容创作|内容制作|内容生产|稿件|改稿|文案|剪辑|自媒体|口播/.test(value)) return creation
  }
  const topic = subject(product)
  return {
    topic,
    recent: `最近一次做${topic}时，您是从哪一步开始的？`,
    context: `最近一次做${topic}时，谁参与了，结果又是怎么核对的？`,
    partnership: `上次和别人一起做${topic}时，您负责了哪一段？`,
    probe: '过程中用到什么工具？最后怎么知道这件事做完了？',
    observe: `${topic}里实际做过的一步和判断结果的依据`,
    scene: {
      issue: `上次做${topic}时，交接后我们回头核对了一次。`,
      enough: '照着原来的清单做，结果就能核对上。',
      detail: '两个人记录的顺序不同，后来对照了一遍。',
      follow: '那次交接时，您先核对了什么？',
    },
  }
}

export function customGoal(work: Activity, goal: MeetingGoal, at: Scene, demo?: string) {
  const ask = at === '商业' ? '您不忙时方便聊两句吗？' : at === '展会' ? '活动间隙方便聊两句吗？'
    : at === '高校' ? '等您有空时方便聊两句吗？' : '您现在方便聊两句吗？'
  if (goal === '了解行业') return {
    goal, opening: `我想了解一下同行怎么做${work.topic}，${ask}`,
    followUp: work.context, recap: `记下${work.observe}，把听到的和自己的猜想分开。`,
  }
  if (goal === '探讨合作') return {
    goal, opening: `想请教一下${work.topic}时怎么分工，${ask}`,
    followUp: work.partnership, recap: '记下双方能各自承担的一步，只保留明确约好的事。',
  }
  return {
    goal, opening: `我在琢磨${work.topic}的做法，${ask}`,
    followUp: work.recent, recap: `记下${work.observe}，尤其留意与预期不同的反例。`,
    example: demo,
  }
}

export function customDemo(product: Product) {
  const hook = product.hook?.trim()
  return !hook || privateOrSales.test(hook) || mayIdentify(hook)
    ? '只用虚构资料演示一个操作，请对方核对结果。'
    : `只用虚构样例演示“${hook}”，请对方核对一步结果。`
}

export function workKind(product: Product) {
  if (['flowpilot','voicebox','studybuddy'].includes(product.id)) return
  return business(product).kind
}

// 两个演练只复现档案写明的操作。其他用途、敏感动作和模型改写仍由使用者自行演示。
export function trialTask(product: Product, example: string) {
  const kind = workKind(product)
  const action = product.hook?.trim()
  if (!kind || !action || privateOrSales.test(action) || mayIdentify(action) || example !== customDemo(product)) return
  if (kind === 'inventory' && /核对|对照|盘点|比对|复点|清点/.test(action) && /货架|库存|商品|盘点/.test(action))
    return kind
  if (kind === 'onboarding' && /入职任务|试做.*(入职|工单)|新人.*(工单|任务)/.test(action))
    return kind
}
