import { useId, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Modal } from './Dialogs'
import { evidenceCount, reviewedQuestion, validCheck, validationFor } from './validation'
import { mayIdentify } from './privacy'
import type { NextCheck, Visit } from './types'
import './validation.css'

type Review = NonNullable<ReturnType<typeof validationFor>>

export function ValidationReview({ visit, result, edit }: { visit: Visit; result: Review; edit: () => void }) {
  return (
    <div className="local-review validation-review">
      {visit.hypothesis && <p><b>原假设</b> {visit.hypothesis.text}</p>}
      <p><b>本地推断</b> {result.finding}</p>
      <small>当日同选点 · {evidenceCount(result)}</small>
      <p><b>建议下一问</b> {result.check.question}</p>
      <button className="link" onClick={edit}>核对下一问 <ArrowRight /></button>
    </div>
  )
}

type CheckDialogProps = {
  visit: Visit
  result: Review
  weekly: boolean
  applyAt?: string
  savedCheck?: NextCheck
  close: () => void
  carry: (check: NextCheck) => void
}

export function CheckDialog({ visit, result, weekly, applyAt, savedCheck, close, carry }: CheckDialogProps) {
  const formId = useId()
  const [draft, set] = useState(result.check)
  const { support, against, finding, unknown, experiment } = result
  const { approach } = reviewedQuestion(draft)
  const subtitle = [visit.source === 'demo' ? '演示记录' : '高德选点', visit.productName, visit.areaName, visit.date].join(' · ')
  return (
    <Modal title="核对下一问" subtitle={subtitle} close={close} footer={(
      <>
        <small>{applyAt ? '同步今日计划 · 用于' + applyAt : '地图未就绪或来源不同，仅存入对应来源的今日计划。'}</small>
        <div className="actions">
          <button type="button" className="link" onClick={close}>忽略建议</button>
          <button form={formId} disabled={!validCheck(draft)} className="primary">
            {applyAt ? savedCheck ? '替换并带回开口卡' : '带回开口卡' : savedCheck ? '替换今日计划的问题' : '只存入今日计划'}
          </button>
        </div>
      </>
    )}>
      <div className="check-origin">
        <details>
          <summary>{weekly ? '近七天' : '当日'} · {evidenceCount(result)}</summary>
          {visit.hypothesis && <p><b>原假设 · {visit.hypothesis.origin}</b>　{visit.hypothesis.text}</p>}
          <p><b>现场记录 · {visit.feedback}</b>　{visit.note}</p>
          <small>只计同产品、同任务类型、同来源、同选点和相同假设的匿名手记。按手动标签分类，一条只算一次。不能代表整个市场。</small>
          {[...support, ...against].filter(item => item.id !== visit.id).map((item) =>
            <p key={item.id}><b>{item.feedback}</b> · {item.date.slice(5)} {item.time.slice(0, 5)} · {item.spotName}　{item.note}</p>)}
        </details>
        <p><b>本地推断</b>　{finding}</p>
        <p><b>待核实</b>　{unknown}</p>
      </div>
      <form className="check-form" id={formId} onSubmit={event => {
        event.preventDefault()
        if (!validCheck(draft)) return
        carry({
          person: draft.person.trim(), hypothesis: draft.hypothesis.trim(), question: draft.question.trim(),
          approach,
        })
        close()
      }}>
        <label>下一次提问
          <textarea required maxLength={160} rows={2} value={draft.question}
            onChange={e => set({ ...draft, question: e.target.value })} />
        </label>
        <label>下次请教谁
          <input required maxLength={90} value={draft.person} placeholder="只写角色，隐去身份"
            onChange={e => set({ ...draft, person: e.target.value })} />
        </label>
        <label>新的假设
          <textarea required maxLength={160} rows={2} value={draft.hypothesis}
            onChange={e => set({ ...draft, hypothesis: e.target.value })} />
        </label>
        {[draft.person, draft.hypothesis, draft.question].some(mayIdentify) && (
          <small role="status" className="problem">问题会显示在提词卡上，请先隐去联系方式或具体地址。</small>
        )}
        <p><b>重新征得同意后</b>　{approach === draft.approach ? experiment
          : '已改用客户跟进情境。用虚构回访改一次日期，问这一步通常怎么交接。'}</p>
        <small>仅保存问题、角色和假设。保留目标和站点，不安排联系。</small>
      </form>
    </Modal>
  )
}
