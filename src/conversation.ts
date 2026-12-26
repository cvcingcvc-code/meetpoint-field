import { business } from './business.ts'
import type { MeetingGuide, Product, Strategy } from './types'

// 只在组件内重放所选分支。预演既没有 Visit 对象，也没有写入记录的接口。
export function dialogueScript(card: Strategy, product?: Product, guide?: MeetingGuide) {
  const goal = guide?.goal ?? '验证产品'
  const trial = product && card.micro.length ? (guide ? guide.example : card.demo) : undefined
  const opening = guide?.opening ?? card.opening
  const question = guide?.followUp ?? card.followUp ?? card.question
  const initial = !guide && card.question && opening.endsWith(card.question)
    ? opening.slice(0, -card.question.length) : opening
  const recent = !guide && /最近一/.test(card.question) ? card.question : question
  const topic = guide?.check?.approach === 'entry' ? 'entry' : goal === '验证产品' && product ? product.id : goal
  const custom = product?.id.startsWith('custom-') && topic !== 'entry' ? product : undefined
  const scenario = custom ? business(custom).scene
    : Object.prototype.hasOwnProperty.call(examples, topic) ? examples[topic]
    : product ? business(product).scene : examples['验证产品']
  return { goal, trial, opening, question, scenario, initial, recent }
}

const examples: Record<string, { issue: string; enough: string; detail: string; follow: string }> = {
  entry: {
    issue: '先在表格里填过一次，后来又要在日历里填。',
    enough: '我们只用一份共享表格，登记一次就够了。',
    detail: '回访日变了，原来的日历提醒得再改一遍。',
    follow: '那次改动时，您在哪些地方更新了什么？',
  },
  了解行业: {
    issue: '那次临时改了计划，我们重新分了工。',
    enough: '我们照着之前的流程做，很顺利。',
    detail: '先请实际做这件事的同事说了他们的顾虑。',
    follow: '当时什么情况让你们决定换个做法？',
  },
  探讨合作: {
    issue: '一起办了场小活动，交接花的时间比准备还长。',
    enough: '我们内部就能完成，暂时不用找合作方。',
    detail: '原来两边都以为对方会准备示例。',
    follow: '当时怎么定谁负责哪一段？',
  },
  flowpilot: {
    issue: '我先记在手机里，隔天才和同事对上。',
    enough: '我们当场就分好负责人了，原来的表格够用。',
    detail: '那次约的时间变了，表格更新了，群里却没同步。',
    follow: '还记得那次交接时，哪一步需要来回确认吗？',
  },
  voicebox: {
    issue: '开头改了一个词，我们又录了一遍。',
    enough: '我们有现成的录音模板，改起来很快。',
    detail: '产品名的重音不太自然，录了几遍才定。',
    follow: '上次重录，是想让听的人听清哪一处？',
  },
  studybuddy: {
    issue: '看懂了例子，换成自己做就不知道从哪开始。',
    enough: '试一道类似的题就会了，用不着别的提示。',
    detail: '我没弄清最后需要交出什么结果。',
    follow: '如果只给一个提示，哪一步最需要它？',
  },
  验证产品: {
    issue: '当时先手动处理了，后来又返过一次工。',
    enough: '原来的做法已经够用了。',
    detail: '交接时才知道大家理解的要求不一样。',
    follow: '当时是在哪一步发现需要重做的？',
  },
}

type Stage = 'start' | 'recent' | 'busy' | 'stop' | 'privacy' | 'issue' | 'enough' | 'probe'
  | 'detail' | 'exception' | 'offer' | 'trial' | 'feedback' | 'mismatch' | 'improve' | 'cooperate' | 'close'
type Option = { to: Stage; text: string }
type Turn = {
  title: string
  say?: string
  hint?: string
  speaker?: '我' | '对方'
  options: Option[]
}
type Script = ReturnType<typeof dialogueScript>

export const invitation = '您愿意花 30 秒，用虚构的例子试一下吗？随时可以停，我们聊到这儿也很好。'

const decline: Option = { to: 'stop', text: '谢谢，我不想继续了。' }
const wrap: Option = { to: 'close', text: '先聊到这里' }
const invite: Option = { to: 'offer', text: '先问对方愿不愿意试' }

function turn(script: Script, stage: Stage): Turn {
  const { initial, recent, scenario, goal, trial } = script
  const finish = (say: string, hint: string): Turn => ({ title: '尊重选择', say, hint, options: [] })
  switch (stage) {
    case 'start':
      return { title: '先问时间', say: initial, speaker: '对方', options: [
        { to: 'recent', text: '可以，您想了解什么？' },
        { to: 'busy', text: '我正赶时间，改天吧。' },
        { to: 'stop', text: '抱歉，我不太想聊。' },
      ] }
    case 'busy':
      return finish('没关系，您先忙。谢谢您！', '让对方决定是否再聊。没有约好时间，就别追着约。')
    case 'stop':
      return finish('明白，谢谢您。那我就不打扰了。', '到这里就好，别再邀请体验或索取联系方式。')
    case 'privacy':
      return finish('完全理解，内部的事不用讲。谢谢您！', '保护隐私，不询问客户身份、文件或截图。')
    case 'recent':
      return { title: '听一次经历', say: recent, speaker: '对方', options: [
        { to: 'issue', text: scenario.issue }, { to: 'enough', text: scenario.enough },
        { to: 'privacy', text: '涉及内部资料，不方便说。' },
      ] }
    case 'issue':
      return { title: '听懂再接话', speaker: '我', hint: '先把情况问清楚，别急着介绍产品。', options: [
        { to: 'probe', text: scenario.follow }, wrap,
      ] }
    case 'probe':
      return { title: '追问细节', speaker: '对方', options: [
        { to: 'detail', text: scenario.detail }, decline,
      ] }
    case 'enough':
      return { title: '留意反例', say: '明白了。方便说说，原来的做法在哪些情况下最合适吗？',
        speaker: '对方', options: [
          { to: 'exception', text: '只要分工清楚，我们就能自己做好。' }, decline,
        ] }
    case 'exception':
      return finish('谢谢，这个条件很有帮助。我会再想想自己的假设。', '把已有做法够用的条件当作反例，先不邀请体验。')
    case 'detail':
      return { title: '由对方决定', speaker: '我', options: [
        ...(trial ? [invite] : []),
        ...(goal === '探讨合作' ? [{ to: 'cooperate' as const, text: '商量一个小范围的合作' }] : []),
        { to: 'close', text: '复述理解，先聊到这里' },
      ] }
    case 'cooperate':
      return { title: '说清分工', say: '要不要先各写一条能做的小事，等您方便时再对一下？也可以先放一放。',
        speaker: '对方', options: [{ to: 'close', text: '可以，等我确认时间再说。' }, decline] }
    case 'offer':
      return { title: '单独征求同意', say: invitation, speaker: '对方', options: [
        { to: 'trial', text: '愿意，用虚构样例试一下。' },
        { to: 'stop', text: '先不试了，谢谢。' },
      ] }
    case 'trial':
      return { title: '模拟体验', options: [{ to: 'feedback', text: '结束模拟体验' }] }
    case 'feedback':
      return { title: '先听不同意见', say: '和您上次的做法相比，哪一步会让您不想用？',
        speaker: '对方', options: [
          { to: 'mismatch', text: '我们已经有这个步骤了，容易重复。' },
          { to: 'improve', text: '我想看看能不能把结果交给同事。' }, decline,
        ] }
    case 'mismatch':
      return finish('谢谢您说得这么具体。重复操作这一步，我得再想想。', '下次检验什么条件下已有工具就够用，不把试过当成有效线索。')
    case 'improve':
      return finish('明白，您关心的是怎么交接。我先回去试一试，今天谢谢您。', '先自行验证交接步骤。只有另行约定，才安排后续联系。')
    case 'close':
      return finish('谢谢您讲了这次经历。我回去理一理，今天就先到这儿。', '只记录真实交流中听到的细节。约定过的事再写入下一步。')
  }
}

// 每步只能从上一轮实际展示的选项中选择。陈旧事件或跳步不产生体验权限。
export function playDialogue(script: Script, choices: string[]) {
  let stage: Stage = 'start'
  let step = turn(script, stage)
  const messages: { who: '我' | '对方'; text: string }[] = [{ who: '我', text: script.initial }]
  for (const id of choices) {
    const option = step.options.find((o) => o.to === id)
    if (!option) break
    if (step.speaker === '对方' || (stage === 'issue' && id === 'probe')) {
      messages.push({ who: step.speaker ?? '我', text: option.text })
    }
    stage = option.to
    step = turn(script, stage)
    if (step.say) messages.push({ who: '我', text: step.say })
  }
  return { ...step, stage, messages, example: stage === 'trial' ? script.trial : undefined }
}
