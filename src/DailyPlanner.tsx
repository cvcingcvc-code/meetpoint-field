import { useState } from 'react'
import { ArrowUpRight, Check, ListChecks, MapPin, Plus, Target, X } from 'lucide-react'
import { Modal } from './Dialogs'
import {
  addStop,
  parseGoal,
  planProgress,
  removeStop,
  stopKey,
  type DailyGoal,
  type DailyPlan,
  type PlanStop,
} from './planning'
import type { NextCheck, Place, Visit } from './types'

function GoalForm({
  goal,
  visited,
  save,
}: {
  goal?: DailyGoal
  visited: number
  save: (goal?: DailyGoal) => void
}) {
  const [target, setTarget] = useState(goal ? String(goal.target) : '')
  const [question, setQuestion] = useState(goal?.question ?? '')
  const draft = parseGoal(target, question)
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (draft) save(draft)
      }}
    >
      <label>
        计划走访点数
        <input
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          placeholder="例如 2"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        />
      </label>
      {target && !draft && (
        <small className="problem" role="alert">
          请填写大于 0 的整数
        </small>
      )}
      <small>今天已走访 {visited} 处，含计划外打卡。同一地点重复打卡只算一处。</small>
      <label>
        今天想验证什么（选填）
        <input
          maxLength={100}
          placeholder="例如，换人跟进时，团队如何交接约定？"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
      </label>
      <div className="actions">
        {goal && (
          <button type="button" className="link" onClick={() => save()}>
            清除目标
          </button>
        )}
        <button className="primary" disabled={!draft}>
          保存并查看计划
        </button>
      </div>
    </form>
  )
}

type PlannerProps = {
  date: string
  productName: string
  source: Place['source']
  plan: DailyPlan
  applyAt?: string
  onUseQuestion: (check: NextCheck) => void
  visits: Visit[]
  candidate?: PlanStop
  connecting: boolean
  disabled: boolean
  onOpen: () => void
  save: (plan: DailyPlan) => void
  locate: (stop: PlanStop) => void
  back: () => void
}

export function DailyPlanner({
  date,
  productName,
  source,
  plan,
  applyAt,
  onUseQuestion,
  visits,
  candidate,
  connecting,
  disabled,
  onOpen,
  save,
  locate,
  back,
}: PlannerProps) {
  const [dialog, setDialog] = useState<'goal' | 'plan' | null>(null)
  const { goal, stops, check } = plan
  const { visited, completed } = planProgress(plan, visits)
  const added = candidate && stops.some((stop) => stopKey(stop) === stopKey(candidate))
  const reached = goal && visited.size >= goal.target
  const subtitle = [productName, date, source === 'demo' ? '演示模式' : '高德选点'].join(' · ')
  const close = () => setDialog(null)
  function open(next: 'goal' | 'plan') {
    onOpen()
    setDialog(next)
  }
  return (
    <>
      <div
        className="grid shrink-0 grid-cols-2 gap-px border-b border-[var(--line)] bg-[var(--line)]
          text-[13px] font-semibold text-[var(--green)]"
      >
        <button
          className="min-h-11 bg-[#f4f8f6] hover:bg-[var(--light)]"
          aria-haspopup="dialog"
          disabled={connecting}
          onClick={() => open('goal')}
        >
          {reached ? <Check /> : <Target />} 今日目标
          <span className="break-all text-xs tabular-nums">
            {goal ? visited.size + '/' + goal.target + ' 处' : '设置'}
          </span>
        </button>
        <button
          className="min-h-11 bg-[#f4f8f6] hover:bg-[var(--light)]"
          aria-haspopup="dialog"
          disabled={connecting}
          onClick={() => open('plan')}
        >
          <ListChecks /> 走访计划
          <span className="text-xs tabular-nums">
            {stops.length ? completed + '/' + stops.length + ' 站' : check ? '有待提问' : candidate ? '添加' : '暂无'}
          </span>
        </button>
      </div>
      {dialog === 'goal' && (
        <Modal title="今日目标" subtitle={subtitle} close={close}>
          <GoalForm
            goal={goal}
            visited={visited.size}
            save={(next) => {
              save({ ...plan, goal: next })
              setDialog(next ? 'plan' : null)
            }}
          />
        </Modal>
      )}
      {dialog === 'plan' && (
        <Modal title="走访计划" subtitle={subtitle} close={close}>
          {goal && (
            <div className="note">
              <b>
                今日目标 · 已走访 {visited.size}/{goal.target} 处{reached && '，已达标'}
              </b>
              {goal.question && <p>{goal.question}</p>}
            </div>
          )}
          {check && (
            <section className="plan-question">
              <b>我的下一问 · {check.person}</b>
              <p>{check.question}</p>
              <small>待验证 · {check.hypothesis}</small>
              <div className="actions">
                <button className="link" onClick={() => save({ ...plan, check: undefined })}>移除问题</button>
                <button className="primary" disabled={!applyAt} onClick={() => {
                  close()
                  onUseQuestion(check)
                }}>用于开口卡</button>
              </div>
              <small>{applyAt ? '当前选点 · ' + applyAt : '请先打开对应来源的地图。'}</small>
            </section>
          )}
          {candidate && (
            <div className="row my-4">
              <div>
                <small>当前选点 · {candidate.areaName}</small>
                <h3>{candidate.spotName}</h3>
              </div>
              <button
                className="primary"
                disabled={disabled || added}
                onClick={() => save(addStop(plan, candidate))}
              >
                {added ? <Check /> : <Plus />}
                {added ? '已加入' : '加入计划'}
              </button>
            </div>
          )}
          {stops.length ? (
            <>
              <small>已打卡 {completed}/{stops.length} 站 · 点击地点返回作战卡，移出计划会保留足迹。</small>
              <ol className="my-2 divide-y divide-[var(--line)]">
                {stops.map((stop, index) => (
                  <li key={stopKey(stop)} className="row py-2">
                    <button
                      className="point-link min-w-0 flex-1 rounded-lg py-1"
                      disabled={disabled}
                      onClick={() => {
                        close()
                        locate(stop)
                      }}
                    >
                      <span className="min-w-0">
                        <b>
                          {index + 1}. {stop.areaName} / {stop.spotName}
                        </b>
                        <small>
                          {visited.has(stopKey(stop)) ? <b className="text-[var(--green)]">已打卡</b> : '待走访'}
                          {' · '}{stop.city} · {stop.peak}
                        </small>
                      </span>
                      <ArrowUpRight />
                    </button>
                    <button
                      className="icon"
                      aria-label={'从计划移除' + stop.spotName}
                      title="移出计划"
                      onClick={() => save(removeStop(plan, stop))}
                    >
                      <X />
                    </button>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <small>{check ? '还没选站点。' : '还没有计划。'}先在作战卡的「具体去哪里」选一处，再加入计划。</small>
          )}
          <button
            className="secondary full"
            onClick={() => {
              close()
              back()
            }}
          >
            <MapPin /> 回到地图选点
          </button>
        </Modal>
      )}
    </>
  )
}
