import {
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  Clock,
  Download,
  FileText,
  Footprints,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Navigation,
  NotebookPen,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { CopyText, Modal } from './Dialogs'
import { walkLink } from './spatial'
import { explainPlace } from './strategy'
import type { recommendPlaces } from './recommend'
import { buildReport, nextLabel, otherVisits, researchMetrics, reviewForVisit, summarize, summaryLines, visitLabel, visitMetrics } from './visits'
import { summarizeWeek, buildWeeklyReport } from './weekly'
import { Weekly } from './WeeklyPanel'
import { canReview, validationFor } from './validation'
import { ValidationReview, CheckDialog } from './ValidationReview'
import type { MeetingGoal, MeetingGuide, NextCheck, Place, Product, Strategy, Visit } from './types'

type PlanProps = {
  place: Place
  ranking: ReturnType<typeof recommendPlaces>
  card: Strategy
  product?: Product
  guide?: MeetingGuide
  hypothesis?: Visit['hypothesis']
  resetQuestion: () => void
  setGoal: (goal: MeetingGoal) => void
  changeProduct: () => void
  index: number
  setIndex: (i: number) => void
  insight: string
  ai: string
  count: number
  open: (s: 'record' | 'qianyu' | 'practice' | 'simulate' | 'match') => void
  disabled: boolean
  research: boolean
  lastVisit?: Visit
}
export function Plan({
  place,
  ranking,
  card,
  product,
  guide,
  hypothesis,
  resetQuestion,
  setGoal,
  changeProduct,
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
  const explanation = explainPlace(place, product)
  const firstChoice = ranking.best?.place.id === place.id && explanation.direct && !ranking.tied
  const [showFormula, toggleFormula] = useState(false)
  const scope = mapped ? '本市最近查过的选点' : '同城模拟选点'
  function showCandidates() {
    const selected = document.querySelector<HTMLButtonElement>('.candidate.picked > button')
      ?? document.querySelector<HTMLButtonElement>('.candidate > button')
    selected?.focus({ preventScroll: true })
    selected?.scrollIntoView({ block: 'center' })
  }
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
          {product && explanation.eligible && (
            <div className="rating" aria-label={'试访优先级 ' + card.score + ' 分'}>
              <b>
                {card.score}
                <sup>{card.tier}</sup>
              </b>
              <small>试访优先级</small>
            </div>
          )}
        </div>
        {place.warning && <p className="warning">{place.warning}</p>}
        <details className="evidence" id="place-evidence">
          <summary>
            <span>
              {explanation.categories.map((p) => (
                <span className="chip" key={p.label}>
                  <i style={{ background: p.color }} />
                  {p.label} <b>{p.count}</b>
                </span>
              ))}
            </span>
            <span>
              地图分析 <ChevronDown />
            </span>
          </summary>
          <div className="analysis-body">
            <b>{scope} · {ranking.rows.length} 个{ranking.scope && ' · ' + ranking.scope}</b>
            {mapped && <small>仅限本次连接最近 6 个选点中的同城结果。未检索全市。</small>}
            {product && <p>{ranking.compared} 个选点参与 {place.radius} m 试访排序。{ranking.mixedRadius && '不同半径分开看。'}
              {ranking.tied && '同分并列，请按预约条件选择。'}</p>}
            {product && explanation.eligible ? (
              <>
                <div className="score-parts">
                  <span>客群匹配 <b>{explanation.fit}</b><small>/55</small></span>
                  <span>样本支撑 <b>{explanation.support}</b><small>/30</small></span>
                  <span>相关点位 <b>{explanation.options}</b><small>/15</small></span>
                </div>
                <div className="formula-line">
                  <span>相关权重 {explanation.matched}/{explanation.total}</span>
                  <button className="link" aria-expanded={showFormula} onClick={() => toggleFormula(value => !value)}>
                    {showFormula ? '收起' : '查看'}计算规则 <ChevronDown />
                  </button>
                </div>
                {showFormula && (
                  <p>{explanation.detail}。餐饮和茶饮各计 1，其他各计 5。相关权重占比乘以 55
                    {explanation.byTask && '，仅从产品用途推测再减半'}，四舍五入得到匹配分。
                    支撑分取相关权重，最高 30。相关点位每处 5 分，最多 3 处。
                    S、A、B 的起分线为 90、75、55，其余为 C。权重是可调整的本地规则。</p>
                )}
              </>
            ) : <p>{card.evidence}</p>}
            <p>{explanation.limit}</p>
            <p><b>什么时候换点</b>　{explanation.counter}</p>
            {product && <small>试访优先级只用于排顺序，不能说明客流、购买意愿或成交率。</small>}
          </div>
          {mapped && (
            <div className="location-check">
              <p>高德{place.lookup === 'keyword' ? '地点检索' : '坐标选点'} · {place.lng.toFixed(5)}, {place.lat.toFixed(5)}</p>
              <p>中心地址 · {place.address || '暂未返回，请核对后再出发'}</p>
              {place.searchAddress && place.address !== place.searchAddress && (
                <p>地名检索地址 · {place.searchAddress}。请核对是否为同一入口。</p>
              )}
            </div>
          )}
          {!!place.areas?.length && <p>高德返回的所在区域 · {place.areas.join('、')}</p>}
          {!!explanation.points.length && (
            <div className="sample-names">
              <b>{mapped ? '本次返回' : '模拟样本'} · {explanation.points.length} 处</b>
              {explanation.samples.map(({ label, count, names, hit, weight }) => (
                <div key={label} className="sample-group">
                  <div>
                    <strong>{label} · {count} 处</strong>
                    {product && <span className={hit ? 'associated' : ''}>
                      {hit ? (explanation.byTask ? '用途推测' : '客群相关') : '未关联'} · 权重 {weight}
                    </span>}
                  </div>
                  <small>{names.join('、')}</small>
                </div>
              ))}
            </div>
          )}
        </details>
        {lastVisit && (
          <p className="note">
            上次在{lastVisit.spotName} · {lastVisit.feedback}。
            {lastVisit.feedback === '明确拒绝' || lastVisit.feedback === '当下没空'
              ? reviewForVisit(lastVisit).action
              : lastVisit.purpose === 'conversation' ? lastVisit.note : lastVisit.next || reviewForVisit(lastVisit).action}
          </p>
        )}
        {insight && <p className="note">我的千舆笔记 · {insight}</p>}
        <div className="hypothesis">
          <div className="row">
            <h3>
              <Users /> {firstChoice ? '为什么推荐这里' : '这里适合聊什么'}
            </h3>
            <button className="link match-action" disabled={disabled} onClick={() => open('match')}>
              <ArrowLeftRight /> 这里适合推什么
            </button>
          </div>
          <p className="why-place">{explanation.reason}</p>
          <p>{card.people}</p>
          <div className="meet-here">
            {card.micro.length > 0 && <div>
              <MapPin />
              <b>{focus?.name ?? '当前在选点中心'}</b>
              <button className="link" onClick={showCandidates}>查看候选 <ChevronDown /></button>
            </div>}
            <div><Clock /><span>建议时间 · {card.peak}</span></div>
            <div className="risk"><ShieldCheck /><span>{card.risk}</span></div>
          </div>
        </div>
        {hypothesis && (
          <details className="assumption" key={hypothesis.origin + hypothesis.text}>
            <summary><b>出发前自查</b><span>原假设 · {hypothesis.origin} <ChevronDown /></span></summary>
            <div>{hypothesis.text}</div>
            <small>这是待验证的判断。提问时先听经历，避免暗示答案。</small>
          </details>
        )}
        <section className="opener" tabIndex={-1} aria-label="怎么开口">
          <div className="row">
            <h3><MessageCircle /> 怎么开口</h3>
            <button className="link" disabled={disabled} onClick={changeProduct}>
              {product ? '改为不带产品' : '选择产品'}
            </button>
          </div>
          <div className="seg goals" role="group" aria-label="见面目的">
            {(['了解行业', '验证产品', '探讨合作'] as const).map((item) => (
              <button
                key={item}
                className={guide?.goal === item ? 'chosen' : ''}
                aria-pressed={guide?.goal === item}
                disabled={disabled}
                onClick={() => setGoal(item)}
              >
                {item}
              </button>
            ))}
          </div>
          {guide?.check && (
            <div className="applied-question">
              <div className="row">
                <b>我的下一问</b>
                <button className="link" onClick={resetQuestion}>恢复原提词</button>
              </div>
              <div>可请教{guide.check.person}</div>
            </div>
          )}
          {guide ? (
            <>
              <small>一句开场</small>
              <p>“{guide.opening}”</p>
              <div className="demo"><b>一个追问</b>{guide.followUp}</div>
              <div className="recap"><b>复盘提示</b>{guide.recap}</div>
              <small>让对方选时间，不想继续就聊到这里。</small>
            </>
          ) : focus ? (
            <>
              <p>“{card.opening}”</p>
              <div className="demo">
                <b>{research ? '追问与验证' : '听一次经历'}</b> {card.followUp}
              </div>
              <small>先听回答。对方愿意再试时，从提词卡打开 30 秒体验。</small>
            </>
          ) : card.micro.length ? (
            <div className="row prompt-actions">
              <small>选好会面点即可查看提词。</small>
              <button className="link" onClick={showCandidates}>选择会面点 <ChevronDown /></button>
            </div>
          ) : <small>先核实会面地点，再选一个见面目的。</small>}
          {(guide || focus) && (
            <div className="row prompt-actions">
              <button className="link" disabled={disabled} onClick={() => open('practice')}>
                打开见面提词卡 <ArrowUpRight />
              </button>
              <CopyText value={guide?.opening ?? card.opening} />
            </div>
          )}
        </section>
        {card.micro.length > 0 && (
          <>
            {!focus && <p className="note" role="status">保留了选点中心。请按本次目的重新选择会面点。</p>}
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
                    {item.distance != null && <small>{item.estimated ? '直线约 ' : ''}{Math.round(item.distance)} m</small>}
                    <ChevronDown />
                  </button>
                  {index === i && (
                    <div>
                      {mapped && item.address && <small>{item.address}</small>}
                      <p>
                        {item.reason} {guide ? '确认场地许可后，约一个双方都方便的时间。' : item.action}
                      </p>
                      {mapped && item.lng != null && item.lat != null && (
                        <div className="spot-links">
                        <button className="link" onClick={() => {
                          setIndex(i)
                          document.querySelector('.map')?.scrollIntoView({ block: 'center' })
                        }}><MapPin /> 在地图看</button>
                        <a
                          className="link"
                          rel="noreferrer"
                          target="_blank"
                          href={walkLink(place, { ...item, type: '' })}
                        >
                          <Navigation />
                          从选点中心步行前往
                        </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {product && <button className="link" onClick={() => open('qianyu')} disabled={disabled}>
          <Sparkles /> 千舆验证
        </button>}
      </div>
      <div className="panel-foot field-actions">
        <button className={(guide ? 'secondary' : 'primary') + ' opener-jump'} onClick={() => {
          const opener = document.querySelector<HTMLElement>('.opener')
          opener?.focus({ preventScroll: true })
          opener?.scrollIntoView({ block: 'start' })
        }} disabled={disabled}><MessageCircle /> 怎么开口</button>
        <button className="secondary" onClick={() => open('simulate')} disabled={disabled || (!guide && !focus)}>
          <MessagesSquare /> 对话预演
        </button>
        <button className={guide ? 'primary' : 'secondary'} onClick={() => open('record')} disabled={disabled}>
          <NotebookPen />
          {guide ? '记下见闻' : '记录这次见面'}
          {count > 0 && <span className="record-total" aria-label={count + ' 次已记'}>{count > 99 ? '99+' : count}</span>}
        </button>
      </div>
    </>
  )
}

export function Compare({
  place,
  ranking,
  product,
  choose,
  close,
  verify,
}: {
  place: Place
  ranking: ReturnType<typeof recommendPlaces>
  product?: Product
  choose: (p: Place) => void
  close: () => void
  verify: (p: Place) => void
}) {
  const { rows: list, scope, compared } = ranking
  return (
    <Modal
      title="区域对比"
      subtitle={
        (product?.name ?? '不带产品') +
        ' · ' +
        (place.source === 'demo' ? '本市演示样本' : '仅本市已查点') +
        (scope ? ' · ' + scope : '') +
        (product ? `，${compared} 处按 ${place.radius} m 试访优先级排序。` : '，选择方便会面的地方。')
      }
      close={close}
    >
      {list.length < 2 && <small>再点选一处地图位置，就能比较两地。</small>}
      {list.map(({ card, place: p, rank, tied, excluded, facts, disambiguation }) => (
        <div key={p.id} className="compare-item">
          <button onClick={() => choose(p)}>
            <div className="row">
              <h3>
                {p.name}
                {place.id === p.id ? ' · 当前' : ''}
              </h3>
              {product && <b>{rank ? (tied ? '并列 ' : '') + card.score + ' 分' : excluded}</b>}
            </div>
            {disambiguation && <p className="place-address">{p.district} · {disambiguation}</p>}
            <small>
              {p.radius} m　{excluded === '半径不同' ? '可切到该点查看同半径选点' : card.evidence}
            </small>
            <p>{facts.reason}</p>
          </button>
          {product && p.id !== place.id && (
            <button className="link" onClick={() => verify(p)}>
              <Sparkles />
              与当前选点一起验证
            </button>
          )}
        </div>
      ))}
      <small>点选区域查看方案。不同半径的样本量不宜直接比较。</small>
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
  product?: Product
  products: Product[]
  viewGroup: (product: Product | undefined, source: Visit['source']) => void
  visits: Visit[]
  allVisits: Visit[]
  applyAt?: string
  savedCheck?: NextCheck
  carry: (check: NextCheck) => void
  switchProduct: () => void
  source: Place['source']
  changeSource: (source: Place['source']) => void
  date: string
  today: string
  changeDate: (date: string) => void
  remove: (id: string) => void
  locate: (v: Visit) => void
  cancelPending: () => void
  back: () => void
}
type DebriefProps = Pick<DailyProps, 'locate' | 'visits'> & { edit: (visit: Visit) => void }
function Debrief({ visits, locate, edit }: DebriefProps) {
  const visit = visits[visits.length - 1]
  const review = reviewForVisit(visit)
  const result = validationFor(visit, visits)
  const follow = visit.feedback !== '明确拒绝' && visit.feedback !== '当下没空'
  return (
    <section className="visit-review" aria-label="最近一次复盘">
      <div className="row">
        <h3>最近一次复盘</h3>
        <button className="link" onClick={() => locate(visit)}><MapPin />回到这一站</button>
      </div>
      <small>{visit.time.slice(0, 5)} · {visit.spotName} <span>· {visitLabel(visit)}</span> <span>· {visit.feedback}</span></small>
      {visit.note && <p className="field-fact"><b>现场记录</b> {visit.note}</p>}
      {follow && visit.next && <p className="field-next"><b>我的下一步</b> {visit.next}</p>}
      {result ? <ValidationReview visit={visit} result={result} edit={() => edit(visit)} /> : (
        <div className="local-review">
          <p><b>本地推断</b> {review.finding}</p>
          <p><b>建议</b> {review.action}</p>
        </div>
      )}
    </section>
  )
}

export function Daily({
  product,
  products,
  viewGroup,
  visits,
  allVisits,
  applyAt,
  savedCheck,
  carry,
  switchProduct,
  source,
  changeSource,
  date,
  today,
  changeDate,
  remove,
  locate,
  cancelPending,
  back,
}: DailyProps) {
  const [preview, set] = useState(false)
  const [weekly, setWeekly] = useState(false)
  const [target, setTarget] = useState<Visit>()
  const edit = (visit: Visit) => {
    cancelPending()
    setTarget(visit)
  }
  const productId = product?.id ?? ''
  const productName = product?.name ?? '不带产品'
  const week = useMemo(
    () => weekly ? summarizeWeek(allVisits, date, productId, source) : null,
    [weekly, allVisits, date, productId, source],
  )
  const metrics = week ?? summarize(visits)
  const result = target && validationFor(target, week?.visits ?? visits)
  const count = week ? week.visits.length : visits.length
  const others = week ? [] : otherVisits(allVisits, date, productId, source, products)
  const report = preview ? week ? buildWeeklyReport(week) : buildReport(visits) : ''
  const title = week ? '走访周报' : '区域日报'
  return (
    <>
      <div className="scroll">
        <div className="row daily-head">
          <h1>{week ? '七天复盘' : date === today ? '今日足迹' : '走访记录'}</h1>
          <input
            type="date"
            aria-label={week ? '周报截止日期' : '选择日期'}
            max={today}
            value={date}
            onChange={(e) => {
              if (e.target.value) changeDate(e.target.value)
            }}
          />
        </div>
        <div className="row filters">
          <button className="filter-product" aria-label={'筛选产品 · ' + productName} onClick={switchProduct}>
            <b>{productName}</b> <ChevronDown />
          </button>
          <select
            value={source}
            aria-label="记录来源"
            onChange={(e) => changeSource(e.target.value as Place['source'])}
          >
            <option value="demo">演示记录</option>
            <option value="amap">高德选点记录</option>
          </select>
        </div>
        <div className="seg period">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              aria-pressed={weekly === value}
              className={weekly === value ? 'chosen' : ''}
              onClick={() => {
                cancelPending()
                setWeekly(value)
              }}
            >
              {value ? '近 7 天' : '当日'}
            </button>
          ))}
        </div>
        {!!others.length && (
          <details key={date + source + '/' + productId} className="other-visits">
            <summary>同日还有 {others.reduce((sum, group) => sum + group.count, 0)} 条记录 <ChevronDown /></summary>
            {others.map(group => (
              <button key={group.source + '/' + group.product?.id} onClick={() => viewGroup(group.product, group.source)}>
                <span>{group.product?.name ?? '不带产品'} · {group.source === 'demo' ? '演示记录' : '高德选点记录'}</span>
                <b>{group.count} 条 <ArrowUpRight /></b>
              </button>
            ))}
          </details>
        )}
        {week && (
          <p className="week-range">
            {week.startDate} 至 {week.endDate} · 走访 {week.activeDays} 天
          </p>
        )}
        {!count ? (
          <div className="empty">
            <Footprints size={36} />
            <h3>{others.length ? '当前筛选下没有记录' : week ? '近 7 天暂无走访记录' : '这一天还没有走访记录'}</h3>
            <p>{others.length ? '展开上方同日记录，切换产品或地图来源。' : '选一个会面点，把听到的一条新发现记下来。'}</p>
            <button className="secondary" onClick={back}>
              回到地图
            </button>
          </div>
        ) : (
          <>
            <p className="sub">
              {metrics.regions.length} 个区域 · {count} 次手动打卡
              {metrics.pitchVisits > 0 && ' · 线索率 = 推广线索总数 ÷ 推广触达总人数'}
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
            {metrics.conversations > 0 && <small>现场见闻 {metrics.conversations} 条 · 单独记录</small>}
            {!week && visits.length > 0 && <Debrief visits={visits} locate={locate} edit={edit} />}
            {week ? (
              <Weekly key={JSON.stringify([productId, source, date])} week={week} locate={locate} cancelPending={cancelPending} edit={edit} />
            ) : metrics.regions.map((r) => (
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
                    {v.purpose === 'conversation' && v.question && <small>当时的追问 · {v.question}</small>}
                    <p>
                      {v.feedback}
                      {v.note && ' · ' + v.note}
                    </p>
                    {v.next && <p>{nextLabel(v)} · {v.next}</p>}
                    {v !== visits[visits.length - 1] && canReview(v) &&
                      <button className="link" onClick={() => edit(v)}>核对这条记录的下一问</button>}
                  </article>
                ))}
                {(r.visits.length > 1 || r.visits[0] !== visits[visits.length - 1]) &&
                  <div className="note">明日建议 · {r.suggestion}</div>}
              </section>
            ))}
          </>
        )}
      </div>
      {!!count && (
        <div className="panel-foot">
          <button className="secondary" onClick={back}>
            <MapPin />
            继续选点
          </button>
          <button
            className="primary"
            onClick={() => {
              cancelPending()
              set(true)
            }}
          >
            <FileText />
            生成{title}
          </button>
        </div>
      )}
      {target && result && <CheckDialog visit={target} result={result} weekly={weekly} applyAt={applyAt}
        savedCheck={savedCheck} close={() => setTarget(undefined)} carry={carry} />}
      {preview && (
        <Modal title={title} subtitle="分享前请核对现场反馈，隐去个人及公司身份信息。" close={() => set(false)}>
          <div className="actions">
            <CopyText value={report} label="复制 Markdown" />
            <button className="primary" onClick={() => download(report, week ? 'week-' + date : date)}>
              <Download />
              {week ? '下载周报' : '下载日报'}
            </button>
          </div>
          <pre>{report}</pre>
        </Modal>
      )}
    </>
  )
}
