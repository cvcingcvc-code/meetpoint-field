import test from 'node:test'
import assert from 'node:assert/strict'
import { dialogueScript, playDialogue } from '../src/conversation.ts'
import { buildStrategy, interview, meetingGuide } from '../src/strategy.ts'
import { places, products } from '../src/data.ts'

const place = places.find((p) => p.id === 'sh-mosu')
const flow = products[0]
function prepare(product, goal) {
  return dialogueScript(buildStrategy(place, product), product, meetingGuide(place, goal, product))
}

const initial = ['recent', 'issue', 'probe', 'detail']
const yes = [...initial, 'offer', 'trial']
test('所有分支可结束，只有提问、听经历、追问并再次同意的路径能打开体验', () => {
  for (const product of [undefined, ...products]) {
    for (const goal of ['验证产品', '探讨合作', '了解行业']) {
      const script = prepare(product, goal)
      let trials = 0, endings = 0
      function check(history) {
        assert.ok(history.length <= 9)
        const state = playDialogue(script, history)
        if (state.example) {
          assert.deepEqual(history, yes)
          trials++
        }
        if (!state.options.length) {
          assert.ok(state.hint)
          endings++
        }
        for (const option of state.options) check([...history, option.to])
      }
      check([])
      assert.equal(trials, product && goal === '验证产品' ? 1 : 0)
      assert.ok(endings >= 6)
    }
  }
})

test('同意聊天、跳步、拒绝、当下没空、隐私和反例都不授予体验权限', () => {
  const script = prepare(flow, '验证产品')
  for (const choices of [['recent'], ['stop'], ['busy'], ['recent','privacy'], ['recent','enough','exception'],
    initial, [...initial,'offer','stop']]) {
    const turn = playDialogue(script, [...choices, 'trial','trial'])
    assert.equal(turn.example,undefined)
    assert.doesNotMatch(JSON.stringify(turn), /改到周四/)
  }
  assert.match(playDialogue(script, yes).example, /改到周四/)
  assert.equal(playDialogue(script, [...yes,'feedback']).example,undefined)
  assert.match(playDialogue(script,['recent','enough','exception']).hint,/反例/)
})

test('模拟经历跟随产品、目的和调研，空样本没有体验入口', () => {
  const details = products.map(p => playDialogue(prepare(p, '验证产品'),initial).messages.at(-1).text)
  assert.equal(new Set(details).size,3)
  const card = buildStrategy(place, flow)
  const research = interview(place, flow, card)
  assert.notEqual(card.followUp,research.followUp)
  assert.doesNotMatch(research.followUp + card.opening + research.opening,/改到周四|看个 30 秒/)
  assert.match(playDialogue(dialogueScript(research, flow),yes).example,/改到周四/)
  assert.equal(playDialogue(dialogueScript({...card, micro:[]},flow),yes).example,undefined)
  const talk = playDialogue(prepare(flow,'探讨合作'),[...initial,'cooperate'])
  assert.equal(talk.stage,'cooperate')
  assert.match(talk.say,/各写/)
})

test('推广与调研预演分开征询时间和提问，先答应交流才听最近一次经历',()=>{
  const local=buildStrategy(place,flow)
  for(const card of [local, interview(place,flow,local)]) {
    const script=dialogueScript(card,flow)
    const first=playDialogue(script,[]).messages[0].text
    assert.match(first,/方便/)
    assert.equal(first.split('？').length,2)
    assert.match(playDialogue(script,['recent']).messages.at(-1).text,/最近一次/)
  }
})
