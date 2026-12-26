import type { Hypothesis, MeetingGuide, NextCheck, Place, Product, Visit } from './types'

export function initialHypothesis(product: Product | undefined, place: Place, question?: string): Hypothesis | undefined {
  if (!product) return
  if (question?.trim()) return { text: question.trim(), origin: '今日目标' }
  const startup = place.source === 'demo' && (place.id === 'sh-mosu' || place.id === 'hz-tech')
  const text = product.id === 'flowpilot' && startup
    ? '创业团队容易忘记跟进客户。' : product.pain.trim()
  if (text) return { text, origin: '档案推测' }
}

export function validHypothesis(value: unknown): value is Hypothesis {
  if (!value || typeof value !== 'object') return false
  const { text, origin } = value as Partial<Hypothesis>
  return typeof text === 'string' && !!text.trim() && typeof origin === 'string' &&
    ['档案推测', '今日目标', '我的判断', '走访计划'].includes(origin)
}

export function validCheck(value: unknown): value is NextCheck {
  if (!value || typeof value !== 'object') return false
  const { person, question, hypothesis, approach } = value as Partial<NextCheck>
  return [person, question, hypothesis].every(field => typeof field === 'string' && !!field.trim())
    && (approach === 'entry' || approach === 'general')
}

export function canReview(visit: Visit) {
  if (!visit.productId || !visit.note?.trim() ||
    ['当下没空','明确拒绝','场地受限'].includes(visit.feedback)) return false
  return !!visit.hypothesis || ['反例','现有做法够用','场景不符'].includes(visit.feedback)
}

type Proposal = { check: NextCheck; unknown: string; experiment: string }
// 只在有明确多次操作线索时才建议核对录入场景。否定或含混的表述回到一般交接问题。
function mentionsReentry(note: string) {
  const repeats = /(?:重复|反复|多处|两边|多次|好几次).{0,7}(?:录入|填写|登记|输入|填表)|重填|多填|再填|再输|重输|重录|录入.{0,4}(?:两次|两遍|多次)/
  const clauses = note.split(/[。！？；，,\n]/).filter(part => repeats.test(part))
  return !!clauses.length && !clauses.some(part =>
    /没有|没再|无须|无需|不用|不必|不再|不需|从未|避免|消除|解决了|不涉及|没遇到|不存在|不是|并非|否认/.test(part))
}

function nextStep(visit: Visit): Proposal {
  // 文本线索仅在使用者已标为反例后选择“要再问的环节”。绝不从文字推断立场或同意。
  if ((visit.productId === 'flowpilot' || visit.workKind === 'followup') &&
    visit.feedback === '反例' && mentionsReentry(visit.note)) {
    return {
      check: {
        person: '实际负责录入客户信息的业务同事',
        question: '最近一次录入客户信息时，您用了哪些工具，有没有来回切换？',
        hypothesis: '跨工具交接客户信息时，可能需要重复录入。',
        approach: 'entry',
      },
      unknown: '哪些信息要重复录入，哪一步可以只填一次？',
      experiment: '用虚构回访把周五改到周四，问其他地方是否也要更新。',
    }
  }
  const general = (person: string, question: string, unknown: string, experiment: string): Proposal => ({
    check: { person, question, hypothesis: visit.hypothesis?.text ?? unknown, approach: 'general' },
    unknown, experiment,
  })
  if (visit.workKind === 'inventory')
    return general('另一位负责交班复点的门店同事',
      '最近一次盘点交班时，接班人怎么知道哪些货架已经核对过？',
      '一次清点就能对上时，是怎样分工和留记录的？',
      '用两行虚构库存，请对方挑出需要复点的货架，讲讲交班时会留什么。')
  if (visit.workKind === 'onboarding')
    return general('另一位负责新人上岗的带教同事',
      '最近一次让新人独立上岗前，您观察到了哪一次实际操作？',
      '看过材料和能够独立完成任务之间，还需要怎样的练习？',
      '给一张信息不全的虚构工单，请对方指出新人可以独立做哪一步。')
  if (visit.workKind === 'creation')
    return general('负责改稿或定稿的内容同事',
      '上次一份文案从初稿到定稿，谁改了哪一处，为什么？',
      '修改源于制作、审核，还是发布渠道发生了变化？',
      '拿一句虚构文案，请对方改一个词，再对照原稿说说是否需要重新审核。')
  if (visit.productId === 'flowpilot' || visit.workKind === 'followup')
    return general('另一位负责客户交接的业务同事',
      '最近一次变更回访安排时，您和接手人分别做了什么？',
      '在什么条件下，原有分工就足以避免遗漏？',
      '用虚构回访改一次日期，请对方核对接手人能看到什么。')
  if (visit.productId === 'voicebox')
    return general('另一位负责内容定稿的同事',
      '最近一次修改口播稿时，哪一部分保留了原来的录音？',
      '文字变化是否总要重录？', '用公开短句改一个重音，请对方比较两次读法。')
  if (visit.productId === 'studybuddy')
    return general('刚做过类似练习的成年学习者',
      '上一次换一道类似的题时，哪些步骤您能独立完成？',
      '去掉提示后还能独立开始吗？', '用虚构样题遮住提示，观察能否自己说出第一步。')
  return general('另一位实际经办人',
    '最近一次完成同类任务时，您沿用了哪些步骤，哪些地方换了做法？',
    '任务量或分工变化后，这次做法是否仍然合适？',
    '用虚构资料演练一个步骤，再请对方与现有做法对照。')
}

// 上层先限定所选日期或周，再严格限定同产品、任务、来源、选点、相同假设。
// 每条有事实记录的手记最多算一次，绝不按体验数、意向或调研条数倍增。
export function validationFor(visit: Visit, scope: Visit[]) {
  if (!canReview(visit)) return
  const text = visit.hypothesis?.text.trim()
  const evidence = new Map<string, Visit>()
  for (const row of scope) {
    if (row.productId !== visit.productId || row.source !== visit.source || row.workKind !== visit.workKind ||
        row.placeId !== visit.placeId || !canReview(row)) continue
    if (text ? row.hypothesis?.text.trim() === text : row.id === visit.id)
      evidence.set(row.id, row)
  }
  if (!evidence.has(visit.id)) return
  const records = [...evidence.values()]
  const support = records.filter(row => row.feedback === '支持假设')
  const against = records.filter(row => row.feedback === '反例')
  const finding = !text ? '当时未记录原假设，仅回看这条线索。'
    : against.length && support.length ? '同时有支持和反例，需区分各自成立的条件。'
    : against.length ? '原假设已有反例，先核对反例成立的条件。'
    : support.length ? '有支持记录，仍需寻找相反经历。'
    : '尚未标明支持或反例，先保留为线索。'
  return { support, against, valid: records.length, finding, ...nextStep(visit) }
}

export function evidenceCount(result: NonNullable<ReturnType<typeof validationFor>>) {
  return `有效手记 ${result.valid} 条 · 支持 ${result.support.length} · 反例 ${result.against.length}`
}

// 用户可把下一问改成另一件事。只保留原建议已有且与新问题有关的录入练习，
// 不根据用户的改写推测立场，也不自动把其他问题转成录入练习。
export function reviewedQuestion(check: NextCheck): NextCheck {
  const relevant = /录入|登记|填写|填表|重填|重录|输入|工具|表格|系统|日历|同步|改.{0,5}日期|客户信息/
  return check.approach === 'entry' && !relevant.test(check.question)
    ? { ...check, approach: 'general' } : check
}

// 新问题只替换提词内容，不会携带上一次的同意或开启体验。
export function applyQuestion(guide: MeetingGuide, check: NextCheck): MeetingGuide {
  if (guide.goal !== '验证产品') return guide
  const reviewed = reviewedQuestion(check)
  const entry = reviewed.approach === 'entry'
  return {
    ...guide, check: reviewed,
    opening: entry ? '想请教一下客户信息是怎么登记的，您现在方便聊两句吗？' : guide.opening,
    followUp: check.question,
    recap: entry ? '记下用了哪些工具，哪些信息只填一次，哪些需要重填。' : '按实际经历核对新假设，支持和反例都值得记录。',
    example: guide.example && entry ? guide.example + ' 问问是否要重复录入，还是只改一次就好。' : guide.example,
  }
}
