import { useEffect, useRef, useState } from 'react'
import { Check, Clock, Volume2 } from 'lucide-react'
import { trialTask } from './business'
import type { Product } from './types'

function FollowUp({ hub }: { hub: boolean }) {
  const [changed, change] = useState(false)
  return (
    <>
      <div className="trial-grid" aria-live="polite">
        <span>负责人<b>{hub ? '小林' : '小陈'}</b></span>
        <span>期限<b>{changed ? '周四' : '周五'}</b></span>
        <span>下一步<b>{hub ? '回访试用团队' : '回访意向用户'}</b></span>
      </div>
      <button className="secondary full" onClick={() => change(!changed)}>
        {changed ? <><Check /> 已改到周四，恢复周五</> : '试着把回访改到周四'}
      </button>
    </>
  )
}

function ReadAloud({ hub }: { hub: boolean }) {
  const words = hub ? ['今天试试', '语音整理', '会议记录'] : ['欢迎参加', '周末', '体验日']
  const [emphasis, choose] = useState(1)
  const speaking = useRef(false)
  const [error, warn] = useState('')
  useEffect(() => () => {
    if (speaking.current) window.speechSynthesis?.cancel()
  }, [])
  function read() {
    try {
      const synth = window.speechSynthesis
      const voice = synth?.getVoices().find((v) => v.localService && /^zh([-_]|$)/i.test(v.lang))
      if (!voice) throw new Error()
      if (speaking.current) synth.cancel()
      if (synth.speaking || synth.pending) return warn('设备正在朗读，请稍后重试。')
      const line = new SpeechSynthesisUtterance(words.map((w, i) => i === emphasis ? '，' + w + '，' : w).join(''))
      line.voice = voice
      line.lang = voice.lang
      line.onend = () => { speaking.current = false }
      line.onerror = () => {
        speaking.current = false
        warn('无法朗读，可按标出的重音自己试读。')
      }
      speaking.current = true
      warn('')
      synth.speak(line)
    } catch {
      warn('未找到本机中文语音，可按标出的重音自己试读。')
    }
  }
  return (
    <>
      <div className="sample-words" role="group" aria-label="选择重音">
        {words.map((word, i) => <button key={word} onClick={() => choose(i)} aria-pressed={emphasis === i}>{word}</button>)}
      </div>
      <button className="secondary full" onClick={read}><Volume2 /> 本机朗读 · 停顿突出所选词</button>
      <small role="status">{error || '只用设备的本地中文语音，无需录音。'}</small>
    </>
  )
}

function Learning({ hub }: { hub: boolean }) {
  const cards = hub ? [
    '先定格式。需要提示时，可以试试「负责人、任务、时间」三列。',
    '再给一条例子。如「小林周四核对讲稿」。',
    '最后核对三列是否都有依据。缺失的信息标为待确认。',
  ] : [
    '假设做 2 杯饮料要 6 勺果汁。先算 1 杯需要几勺。',
    '按同一比例，5 杯需要几勺？先自己算一遍。',
    '核对答案。每杯 3 勺，5 杯共 15 勺。',
  ]
  const [step, change] = useState(0)
  return (
    <>
      <div className="lesson" aria-live="polite"><b>{step + 1} / 3</b> {cards[step]}</div>
      <button className="secondary full" onClick={() => change((step + 1) % 3)}>
        {['下一步', '核对结果', '再练一次'][step]}
      </button>
    </>
  )
}

function WorkTrial({ task }: { task: 'inventory' | 'onboarding' }) {
  const [picked, pick] = useState<number>()
  const inventory = task === 'inventory'
  const choices = inventory ? [
    ['货架 A', '账面 8 · 实盘 8', '账实相符。看看另一排货架。'],
    ['货架 B', '账面 9 · 实盘 7', '比账面少 2 件。先标记复点，核对后再决定是否调整库存。'],
  ] : [
    ['直接结单', '按原计划完成', '还缺少处理结果。带教时可以请新人说说先查什么。'],
    ['先核对资料', '查看处理记录', '核实处理结果，再决定是否结单。现场通常由谁确认？'],
  ]
  return (
    <div className="work-trial">
      <b>{inventory ? '交班前，哪一排需要复点？' : '新人的工单没有处理结果，下一步怎么做？'}</b>
      <div className="sample-words">
        {choices.map(([label, hint], i) =>
          <button key={label} aria-pressed={picked === i} onClick={() => pick(i)}>
            <b>{label}</b><small>{hint}</small>
          </button>)}
      </div>
      <div role="status">{picked == null ? '点选一种做法，随时可以更改。' : choices[picked][2]}</div>
    </div>
  )
}

export function Trial({ product, example, simulated = false, stop }: {
  product: Product; example: string; simulated?: boolean; stop: () => void
}) {
  const [until] = useState(() => Date.now() + 30_000)
  const [left, change] = useState(30)
  const root = useRef<HTMLDivElement>(null)
  const end = useRef(stop)
  useEffect(() => { end.current = stop }, [stop])
  useEffect(() => {
    root.current?.focus({ preventScroll: true })
    root.current?.scrollIntoView({ block: 'nearest' })
    function tick() {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      if (!seconds) end.current()
      else change(seconds)
    }
    const id = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [until])

  // 内置交互必须与当前展示的示例一致。自建档案仅提供明确标注的情境练习。
  const flow = product.id === 'flowpilot' && /小[林陈]周五回访/.test(example)
  const voice = product.id === 'voicebox' && /今天试试语音整理|欢迎参加周末/.test(example)
  const study = product.id === 'studybuddy' && /虚构会议记录|比例换算/.test(example)
  const work = trialTask(product, example)
  return (
    <div className="trial-box" ref={root} tabIndex={-1}>
      <div className="row">
        <b>{simulated ? '模拟体验' : '30 秒体验'} · {product.name}</b>
        <span role="timer"><Clock />{left} 秒</span>
      </div>
      <progress aria-label="剩余时间" max={30} value={left} />
      <small>{flow || voice || study ? '本地交互样例'
        : work ? '本地情境练习，未连接实际产品' : '现场演示指引，请使用自己的产品'} · 只用虚构资料</small>
      <p>{example}</p>
      {flow && <FollowUp hub={example.includes('小林')} />}
      {voice && <ReadAloud hub={example.includes('今天试试')} />}
      {study && <Learning hub={example.includes('虚构会议记录')} />}
      {work && <WorkTrial task={work} />}
      {simulated && <button className="link" onClick={stop}>结束模拟体验</button>}
    </div>
  )
}
