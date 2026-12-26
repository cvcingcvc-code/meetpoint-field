import {
  ArrowUpRight,
  ChevronDown,
  Clock,
  Download,
  FileText,
  Footprints,
  MapPin,
  MessageCircle,
  Navigation,
  NotebookPen,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import { CopyText, Modal } from './Dialogs'
import { walkLink } from './spatial'
import { buildStrategy } from './strategy'
import { buildReport, researchMetrics, summarize, summaryLines, visitMetrics } from './visits'
import type { Place, Product, Strategy, Visit } from './types'

type PlanProps = {
  place: Place
  card: Strategy
  index: number
  setIndex: (i: number) => void
  insight: string
  ai: string
  count: number
  open: (s: 'record' | 'qianyu' | 'practice') => void
  disabled: boolean
  research: boolean
  lastVisit?: Visit
}
export function Plan({
  place,
  card,
  index,
  setIndex,
  insight,
  ai,
  count,
  open,
  disabled,
  lastVisit,
  research,
}: PlanProps) {
  const focus = card.micro[index]
  const mapped = place.source === 'amap'
  return (
    <>
      <div className="scroll">
        <div className="row intro">
          <div>
            <p className="caption">
              <MapPin />
              {place.city} · {place.district} <span>/</span> {place.type.split(';').pop()}
            </p>
            <h1>{place.name}</h1>
            <p className="source">
              {mapped ? '高德周边检索 · ' + place.queriedAt : '模拟场所'} · {place.radius} m · {ai}
            </p>
          </div>
          <div className="rating" aria-label={'试访优先级 ' + card.score + ' 分'}>
            <b>
              {card.score}
              <sup>{card.tier}</sup>
            </b>
            <small>试访优先级</small>
          </div>
        </div>
        {place.warning && <p className="warning">{place.warning}</p>}
        <details className="evidence">
          <summary>
            <span>
              {place.poIs.map((p) => (
                <span className="chip" key={p.label}>
                  <i style={{ background: p.color }} />
                  {p.label} <b>{p.count}</b>
                </span>
              ))}
            </span>
            <span>
              依据 <ChevronDown />
            </span>
          </summary>
          <p>{card.evidence}。分数用于安排试访顺序，场所样本无法证明人群比例或转化率。</p>
          {place.address && <p>中心地址 · {place.address}</p>}
          <small>{place.rawPois.map((p) => p.name).join('、')}</small>
        </details>
        {lastVisit && (
          <p className="note">
            上次在{lastVisit.spotName} · {lastVisit.feedback}。
            {lastVisit.next || summarize([lastVisit]).regions[0].suggestion}
          </p>
        )}
        {insight && <p className="note">我的千舆笔记 · {insight}</p>}
        <div className="hypothesis">
          <h3>
            <Users /> 先找谁聊
          </h3>
          <p>{card.people}</p>
          <small>
            <Clock />
            建议试访　{card.peak}
          </small>
        </div>
        {!!focus && (
          <>
            <div className="opener">
              <div className="row">
                <h3>
                  <MessageCircle /> 这样开场
                </h3>
                <CopyText value={card.opening} />
              </div>
              <p>“{card.opening}”</p>
              <div className="demo">
                <b>{research ? '追问与验证' : '30 秒体验'}</b> {card.demo}
              </div>
              <button className="link" disabled={disabled} onClick={() => open('practice')}>
                打开见面提词卡 <ArrowUpRight />
              </button>
            </div>
          </>
        )}
        {card.micro.length > 0 && (
          <>
            {!focus && <p className="note">当前定位在打卡中心，可另选候选地点。</p>}
            <div className="row spots-head">
              <h3>
                <MapPin /> 具体去哪里
              </h3>
              <small>
                {mapped ? '候选地点' : '演示点位'} · {card.micro.length} 处
              </small>
            </div>
            <div className="candidates">
              {card.micro.map((item, i) => (
                <div key={item.name} className={index === i ? 'candidate picked' : 'candidate'}>
                  <button onClick={() => setIndex(i)} aria-pressed={index === i}>
                    <span>{i + 1}</span>
                    <strong>{item.name}</strong>
                    {item.distance != null && <small>{Math.round(item.distance)} m</small>}
                    <ChevronDown />
                  </button>
                  {index === i && (
                    <div>
                      <p>
                        {item.reason} {item.action}
                      </p>
                      {mapped && item.lng != null && item.lat != null && (
                        <a
                          className="link"
                          rel="noreferrer"
                          target="_blank"
                          href={walkLink(place, { ...item, type: '' })}
                        >
                          <Navigation />
                          从选点中心步行前往
                        </a>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        <p className="risk">
          <ShieldCheck />
          {card.risk}
        </p>
      </div>
      <div className="panel-foot">
        <button className="secondary" onClick={() => open('qianyu')} disabled={disabled}>
          <Sparkles />
          千舆验证
        </button>
        <button className="primary" onClick={() => open('record')} disabled={disabled}>
          <NotebookPen />
          记录这次见面{count > 0 ? ' · ' + count + ' 次已记' : ''}
        </button>
      </div>
    </>
  )
}

export function Compare({
  place,
  choices,
  product,
  choose,
  close,
  verify,
}: {
  place: Place
  choices: Place[]
  product: Product
  choose: (p: Place) => void
  close: () => void
  verify: (p: Place) => void
}) {
  const list = choices
    .map((p) => ({ p, card: buildStrategy(p, product) }))
    .sort((a, b) => b.card.score - a.card.score)
  return (
    <Modal
      title="区域对比"
      subtitle={
        product.name +
        ' · ' +
        (place.source === 'demo' ? '本市演示样本' : '最近查询的高德选点') +
        '，按试访优先级排序。'
      }
      close={close}
    >
      {list.length < 2 && <small>再点选一处地图位置，就能比较两地。</small>}
      {list.map(({ card, p }) => (
        <div key={p.id} className="compare-item">
          <button onClick={() => choose(p)}>
            <div className="row">
              <h3>
                {p.name}
                {place.id === p.id ? ' · 当前' : ''}
              </h3>
              <b>{card.score} 分</b>
            </div>
            <small>
              {p.radius} m　{card.evidence}
            </small>
            <p>{card.people}</p>
          </button>
          {p.id !== place.id && (
            <button className="link" onClick={() => verify(p)}>
              <Sparkles />
              与当前选点一起验证
            </button>
          )}
        </div>
      ))}
      <small>点选区域查看方案。不同半径的样本量不宜直接比较，建议用千舆按统一范围复核。</small>
    </Modal>
  )
}

function download(text: string, date: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
  a.download = 'MeetPoint-' + date + '.md'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

type DailyProps = {
  product: Product
  visits: Visit[]
  source: Place['source']
  changeSource: (source: Place['source']) => void
  date: string
  today: string
  changeDate: (date: string) => void
  remove: (id: string) => void
  locate: (v: Visit) => void
  onPreview: () => void
  back: () => void
}
export function Daily({
  product,
  visits,
  source,
  changeSource,
  date,
  today,
  changeDate,
  remove,
  locate,
  onPreview,
  back,
}: DailyProps) {
  const [preview, set] = useState(false)
  const metrics = summarize(visits)
  const report = preview ? buildReport(visits) : ''
  return (
    <>
      <div className="scroll">
        <div className="row daily-head">
          <h1>{date === today ? '今日足迹' : '走访记录'}</h1>
          <input
            type="date"
            aria-label="选择日期"
            max={today}
            value={date}
            onChange={(e) => {
              if (e.target.value) changeDate(e.target.value)
            }}
          />
        </div>
        <div className="row filters">
          <b>{product.name}</b>
          <select
            value={source}
            aria-label="记录来源"
            onChange={(e) => changeSource(e.target.value as Place['source'])}
          >
            <option value="demo">演示记录</option>
            <option value="amap">高德选点记录</option>
          </select>
        </div>
        {!visits.length ? (
          <div className="empty">
            <Footprints size={36} />
            <h3>这一天还没有走访记录</h3>
            <p>选好要去的地点，把见到的人数和一句反馈记下来。</p>
            <button className="secondary" onClick={back}>
              回到地图
            </button>
          </div>
        ) : (
          <>
            <p className="sub">
              {metrics.regions.length} 个区域 · {visits.length} 次手动打卡
              {metrics.pitchVisits > 0 && ' · 线索率 = 推广线索数 ÷ 推广触达人数'}
            </p>
            {metrics.pitchVisits > 0 && (
              <div className="stats">
                {[
                  ['推广场次', metrics.pitchVisits],
                  ['推广触达', metrics.reach],
                  ['体验', metrics.trials],
                  ['线索', metrics.leads],
                  ['线索率', metrics.reach ? metrics.rate + '%' : '—'],
                ].map(([k, v]) => (
                  <div key={k}>
                    <b>{v}</b>
                    <small>{k}</small>
                  </div>
                ))}
              </div>
            )}
            {metrics.research.visits > 0 && <p className="note">{researchMetrics(metrics.research)}</p>}
            {metrics.regions.map((r) => (
              <section className="region" key={r.name}>
                <div className="row">
                  <h3>{r.name}</h3>
                </div>
                {summaryLines(r).map((line) => (
                  <small key={line}>{line}</small>
                ))}
                {r.visits.map((v) => (
                  <article key={v.id}>
                    <div className="row">
                      <button className="point-link" onClick={() => locate(v)}>
                        <small>{v.time.slice(0, 5)}</small>
                        <b>
                          {v.areaName}
                          {v.areaName === v.spotName ? '' : ' / ' + v.spotName}
                        </b>
                        <ArrowUpRight />
                      </button>
                      <button
                        className="icon"
                        title="删除记录"
                        onClick={() => {
                          if (window.confirm('确认删除这次走访记录？')) remove(v.id)
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                    <small>{visitMetrics(v)}</small>
                    <p>
                      {v.feedback}
                      {v.note && ' · ' + v.note}
                    </p>
                    {v.next && <p>下一步 · {v.next}</p>}
                  </article>
                ))}
                <div className="note">明日建议 · {r.suggestion}</div>
              </section>
            ))}
          </>
        )}
      </div>
      {!!visits.length && (
        <div className="panel-foot">
          <button className="secondary" onClick={back}>
            <MapPin />
            继续选点
          </button>
          <button
            className="primary"
            onClick={() => {
              onPreview()
              set(true)
            }}
          >
            <FileText />
            生成区域日报
          </button>
        </div>
      )}
      {preview && (
        <Modal title="区域日报" subtitle="分享前请核对现场反馈，隐去个人信息。" close={() => set(false)}>
          <div className="actions">
            <CopyText value={report} label="复制 Markdown" />
            <button className="primary" onClick={() => download(report, date)}>
              <Download />
              下载日报
            </button>
          </div>
          <pre>{report}</pre>
        </Modal>
      )}
    </>
  )
}
