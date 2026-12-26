import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { Visit } from './types'
import { nextLabel, summaryLines, visitLabel, visitMetrics, visitPoint } from './visits'
import { feedbackText, type WeekSummary } from './weekly'
import { canReview } from './validation'

type BreakdownProps = {
  week: WeekSummary
  locate: (visit: Visit) => void
  cancelPending: () => void
  edit: (visit: Visit) => void
}

function ByDay({ week, locate, cancelPending, edit }: BreakdownProps) {
  const [chosen, select] = useState(week.visits[week.visits.length - 1].date)
  const day = week.days.find((item) => item.date === chosen)!
  const max = Math.max(...week.days.map((item) => item.visits.length))
  return (
    <section className="week-days">
      <small>每日打卡次数 · 点日期查看明细，地图仍按截止日显示。</small>
      <div className="day-chart" onClickCapture={cancelPending}>
        {week.days.map(({ date, visits }) => (
          <button
            key={date}
            aria-label={date + '，' + visits.length + ' 次打卡'}
            aria-pressed={date === chosen}
            onClick={() => select(date)}
          >
            <b>{visits.length}</b>
            <span><i style={{ height: visits.length / max * 100 + '%' }} /></span>
            <small>{date.slice(5).replace('-', '/')}</small>
          </button>
        ))}
      </div>
      <h3>{chosen} · {day.visits.length} 次打卡</h3>
      {summaryLines(day).map((line) => <small key={line}>{line}</small>)}
      {!day.visits.length && <p className="note">这一天没有打卡。</p>}
      {day.visits.map((item) => (
        <article key={item.id} className="day-entry">
          <button className="point-link" onClick={() => locate(item)}>
            <b>{item.time.slice(0, 5)} · {visitPoint(item)}</b><ArrowUpRight />
          </button>
          <small>{item.city} · {item.district}　{visitMetrics(item)}</small>
          {item.purpose === 'conversation' && item.question && <small>当时的追问 · {item.question}</small>}
          {feedbackText(item) && <p>{feedbackText(item)}</p>}
          {item.next && <p>{nextLabel(item)} · {item.next}</p>}
          {canReview(item) && <button className="link" onClick={() => edit(item)}>核对下一问</button>}
        </article>
      ))}
    </section>
  )
}

function RegionReview({ region, edit }: { region: WeekSummary['regions'][number]; edit: BreakdownProps['edit'] }) {
  const { counter, action } = region
  return (
    <section className="region week-region">
      <div className="row">
        <h3>{region.name}</h3>
        <small>{region.spots.length} 处 · {region.visits.length} 次</small>
      </div>
      {summaryLines(region).map((line) => <small key={line}>{line}</small>)}
      <details className="week-spots">
        <summary>点位明细 <ChevronDown /></summary>
        {region.spots.map((spot) => (
          <article key={spot.id}>
            <b>{spot.name}</b>
            {summaryLines(spot).map((line) => <small key={line}>{line}</small>)}
          </article>
        ))}
      </details>
      <h4>最近反馈</h4>
      {!region.recent.length && <small>暂无现场反馈。</small>}
      {region.recent.map((item) => (
        <article key={item.id}>
          <small>
            {item.date.slice(5)} · {visitPoint(item)} · {visitLabel(item)}
          </small>
          {item.purpose === 'conversation' && item.question && <small>当时的追问 · {item.question}</small>}
          <p>{item === counter && <b className="counter">反例线索 · </b>}{feedbackText(item)}</p>
        </article>
      ))}
      {counter && !region.recent.includes(counter) && (
        <p className="note">反例线索 · {counter.date} · {visitPoint(counter)}<br />{feedbackText(counter)}</p>
      )}
      <div className="note">
        <b>下周先验证什么</b>
        <p>{region.question}</p>
        {counter && canReview(counter) && <button className="link" onClick={() => edit(counter)}>核对反例的下一问</button>}
        {action && <p>记录的下一步 · {action.date.slice(5)} · {visitPoint(action)}<br />{action.next}</p>}
        {!!region.recent.length && <small>{region.suggestion}</small>}
      </div>
    </section>
  )
}

export function Weekly({ week, locate, cancelPending, edit }: BreakdownProps) {
  const [byDay, change] = useState(false)
  return (
    <>
      <div className="row week-heading">
        <h3>走访明细</h3>
        <div className="seg" onClickCapture={cancelPending}>
          <button className={!byDay ? 'chosen' : ''} aria-pressed={!byDay} onClick={() => change(false)}>按区域</button>
          <button className={byDay ? 'chosen' : ''} aria-pressed={byDay} onClick={() => change(true)}>按天</button>
        </div>
      </div>
      <small>{week.pitchVisits ? '按场次累计。比较区域时请核对样本量，线索率高低不能单独证明产品效果。' : '仅汇总手动记录，个人经历仍需交叉核实。'}</small>
      {byDay
        ? <ByDay week={week} locate={locate} cancelPending={cancelPending} edit={edit} />
        : week.regions.map((r) => <RegionReview key={r.name} region={r} edit={edit} />)}
    </>
  )
}
