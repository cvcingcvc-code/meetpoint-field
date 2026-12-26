import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { Modal } from './Dialogs'
import { Trial } from './Trial'
import { dialogueScript, playDialogue } from './conversation'
import type { MeetingGuide, Product, Strategy } from './types'

type Props = {
  guide?: MeetingGuide
  product?: Product
  card: Strategy
  context: string
  close: () => void
  practice: () => void
}

export function Conversation({ guide, product, card, context, close, practice }: Props) {
  const [choices, set] = useState<string[]>([])
  const frame = useRef<HTMLDivElement>(null)
  const state = playDialogue(dialogueScript(card, product, guide), choices)
  const ended = state.options.length === 0
  const pick = (id: string) => set((prev) => prev === choices ? [...prev, id] : prev)
  useEffect(() => {
    if (state.example) return
    if (choices.length) frame.current?.focus({ preventScroll: true })
    frame.current?.closest('dialog')?.scrollTo({ top: 0 })
  }, [choices, state.example])
  return (
    <Modal title="对话预演" subtitle={context} close={close}>
      <div className="simulation" ref={frame} tabIndex={-1}>
        <div className="row">
          <b>{state.title}</b>
          <small>本地模拟 · 不写入足迹</small>
        </div>
        <div className="exchanges" aria-live="polite" aria-atomic="true">
          {!state.example && state.messages.slice(-2).map(({ who, text }, i) => (
            <div key={i} className={who === '我' ? 'my-line' : 'their-line'}>
              <small>{who === '我' ? '我' : '对方 · 模拟'}</small>
              <p>{text}</p>
            </div>
          ))}
        </div>
        {state.hint && <p className="practice-hint">{state.hint}</p>}
        {state.example && product ? (
          <Trial example={state.example} product={product} simulated stop={() => pick('feedback')} />
        ) : !ended && (
          <div className="reply-list" key={state.stage}>
            <small>{state.speaker === '我' ? '我想怎么接' : '选一种对方可能的回答'}</small>
            {state.options.map((option) => (
              <button key={option.to} onClick={() => pick(option.to)}>
                {option.text}<ChevronRight />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="actions practice-actions">
        <button className="link" disabled={!choices.length}
          onClick={() => set(choices.slice(0, state.stage === 'feedback' ? -2 : -1))}>
          <ArrowLeft /> 上一步
        </button>
        <button className="link" disabled={!choices.length} onClick={() => set([])}>
          <RotateCcw /> 重新预演
        </button>
        <button className={ended ? 'primary' : 'secondary'} onClick={practice}>现场提词卡</button>
      </div>
    </Modal>
  )
}
