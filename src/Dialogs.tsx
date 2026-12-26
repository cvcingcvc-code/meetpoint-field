import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Check, Copy, FileText, MapPin, MessageCircle, Plus, X } from 'lucide-react'
import { dialogueScript, invitation } from './conversation'
import { Trial } from './Trial'
import { emptyApi, products } from './data'
import { amapConfigIssue } from './amapLoader'
import { promptsFor } from './qianyu'
import { mayIdentify } from './privacy'
import { validateCounts, validateResearchCounts } from './visits'
import type { ApiConfig, MeetingGuide, Place, Product, Strategy, Visit, VisitResult } from './types'

type Close = { close: () => void }
export function Modal({
  title,
  subtitle,
  close,
  children,
  footer,
}: Close & { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const content = <><p className="sub">{subtitle}</p>{children}</>
  useEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={close}
      aria-labelledby="modal-title"
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className={footer ? 'modal-inside form-layout' : 'modal-inside'}>
        <div className="row">
          <h2 id="modal-title">{title}</h2>
          <button className="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {footer ? (
          <>
            <div className="form-body">{content}</div>
            <div className="form-footer">{footer}</div>
          </>
        ) : content}
      </div>
    </dialog>
  )
}

export function CopyText({ value, label = '复制' }: { value: string; label?: string }) {
  const [state, set] = useState<'ready' | 'copied' | 'manual'>('ready')
  useEffect(() => {
    set('ready')
  }, [value])
  useEffect(() => {
    if (state !== 'copied') return
    const id = setTimeout(() => set('ready'), 2000)
    return () => clearTimeout(id)
  }, [state])
  return (
    <>
      <button
        className="link"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set('copied')
          } catch {
            set('manual')
          }
        }}
      >
        {state === 'copied' ? (
          <>
            <Check />
            已复制
          </>
        ) : (
          <>
            <Copy />
            {label}
          </>
        )}
      </button>
      {state === 'manual' && (
        <textarea
          className="manual"
          readOnly
          aria-label="请手动复制"
          value={value}
          autoFocus
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  )
}

export function ProductDialog({
  product,
  custom,
  save,
  close,
}: Close & { product?: Product; custom: Product[]; save: (p?: Product) => void }) {
  const [draft, edit] = useState<Product | null>(null)
  const fields = [
    ['name', '产品名称', '例：回访助手'],
    ['tagline', '一句话介绍', '帮门店把咨询变成回访计划'],
    ['audience', '想见的人', '例如门店店主、销售主管'],
    ['pain', '他们最头疼的事', '换班后忘记跟进顾客'],
    ['hook', '30 秒能演示什么', '用一条虚构咨询生成回访清单'],
  ] as const
  return (
    <Modal
      title={draft ? '产品档案' : '这次带产品吗？'}
      subtitle={draft ? '用一件具体工作描述用途。请勿填写姓名、联系方式或客户原声。' : '受 2050 大会启发，带着一个问题去见人。产品可以不选。'}
      close={close}
    >
      {!draft ? (
        <>
          <div className="product-option">
            <button onClick={() => save()}>
              <span className="avatar"><MessageCircle /></span>
              <span>
                <b>不带产品</b>
                <small>聊聊行业或合作，记下一条新发现</small>
              </span>
              {!product && <Check />}
            </button>
          </div>
          {[...products, ...custom].map((p) => (
            <div key={p.id} className="product-option">
              <button onClick={() => save(p)}>
                <span className="avatar" style={{ backgroundColor: p.color }}>
                  {p.name[0]}
                </span>
                <span>
                  <b>{p.name}</b>
                  <small>{p.tagline}</small>
                </span>
                {p.id === product?.id && <Check />}
              </button>
              <button className="link" onClick={() => edit({ ...p, id: custom.includes(p) ? p.id : '' })}>
                {custom.includes(p) ? '编辑' : '套用'}
              </button>
            </div>
          ))}
          <button
            className="primary full"
            onClick={() =>
              edit({ name: '', tagline: '', audience: '', pain: '', hook: '', id: '', color: '#7354a4' })
            }
          >
            <Plus />
            新建我的产品
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const clean = { ...draft }
            for (const [key] of fields) clean[key] = clean[key].trim()
            save({ ...clean, id: clean.id || 'custom-' + Date.now() })
          }}
        >
          {fields.map(([key, label, placeholder]) => (
            <label key={key}>
              {label}
              <input
                required
                maxLength={key === 'name' ? 25 : 90}
                value={draft[key]}
                placeholder={placeholder}
                onChange={(e) => edit({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
          <div className="actions">
            <button type="button" className="secondary" onClick={() => edit(null)}>
              返回
            </button>
            <button className="primary" disabled={fields.some(([key]) => !draft[key].trim())}>
              保存并选用
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}

export function ApiDialog({ api, failure, check, initialKeyword, save, close }: Close & {
  api: ApiConfig
  failure: string
  check: string
  initialKeyword: string
  save: (a: ApiConfig, query?: string) => void
}) {
  const [draft, set] = useState(api)
  const [query, setQuery] = useState(initialKeyword)
  if (location.protocol === 'file:') {
    return (
      <Modal title="离线演示" subtitle="本地文件仅使用演示地图和本地策略。" close={close}>
        <p>连接高德和模型服务，请通过已获准的 HTTP(S) 地址打开页面。</p>
        <button className="primary full" onClick={close}>继续演示</button>
      </Modal>
    )
  }
  const field = (name: keyof ApiConfig, label: string, hint: string, secret = false) => (
    <label>
      {label}
      <input
        autoComplete="off"
        type={secret ? 'password' : 'text'}
        placeholder={hint}
        value={draft[name]}
        onChange={(e) => set({ ...draft, [name]: e.target.value.trim() })}
      />
    </label>
  )
  const issue = amapConfigIssue(draft)
  const sameMap = draft.amapKey === api.amapKey && draft.securityJsCode === api.securityJsCode
  const retry = !!(sameMap && failure && draft.amapKey)
  const showTarget = !api.amapKey || !sameMap || !!failure
  const incomplete = !!issue || !!(draft.apiKey && (!draft.model || !draft.baseURL))
    || !!(showTarget && draft.amapKey && !query.trim())
  return (
    <Modal
      title="连接服务"
      subtitle="密钥只存于本页内存，刷新即清除。请用受限的测试凭据，不要发到聊天里。"
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!incomplete) save(draft, query)
        }}
      >
        <h3>高德地图 · JS API 2.0</h3>
        {check && sameMap && (
          <div className="map-check">
            <p className={failure ? 'warning' : ''} role="status">{check}</p>
            <CopyText value={'见一面 · 高德 JS API 2.0\n' + check} label="复制检测结果" />
          </div>
        )}
        <div className="map-setup">
          <p>当前主机 <b>{location.hostname}</b>，请核对高德域名白名单。</p>
          {showTarget && <p>连接后先在高德搜索「{query.trim() || '请填写地点'}」。</p>}
        </div>
        {showTarget && <label>首查地点
          <input value={query} maxLength={80} onChange={(e) => setQuery(e.target.value)}
            placeholder="输入城市、区名和地标，支持全国搜索" autoComplete="off" />
        </label>}
        {field('amapKey', 'Web 端 Key', '高德控制台 → 应用管理 → 我的应用', true)}
        {field('securityJsCode', '安全密钥 securityJsCode', '在同一条 Web 端 Key 下查看', true)}
        {issue && <p className="warning" role="alert">{issue}</p>}
        <details className="map-help">
          <summary>在哪里找安全密钥？</summary>
          <p>打开高德开放平台控制台，进入「应用管理 → 我的应用」，展开你的应用。找到「Web 端（JS API）」这一行，在同一行查看 Key 和安全密钥。两项分别填写，不要带上字段名。</p>
        </details>
        <small>
          两项都留空可继续演示。请选「Web 端（JS API）」，Web 服务 Key 不能代替安全密钥。高德会收到搜索词和选点坐标。
        </small>
        <details className="model-settings" open={!!api.apiKey}>
          <summary>可选 · 模型设置（地图无需填写）</summary>
          {field('baseURL', 'Chat Completions 接口地址', 'https://服务域名/v1')}
          <div className="columns">
            {field('model', '模型名称', '服务商提供的模型 ID')}
            {field('apiKey', 'API Key', '留空使用本地策略', true)}
          </div>
          <small>
            启用后，在推广选点时自动发送产品资料和场景描述。不会附带足迹、原声或地图坐标。请先去掉档案中的个人和位置资料，确认接口可信且支持跨域。
          </small>
          {draft.apiKey && (!draft.model || !draft.baseURL) && <small className="problem">还需填写模型名称和接口地址。</small>}
        </details>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => save(emptyApi)}>
            清除配置
          </button>
          <button className="primary" disabled={incomplete}>
            {retry ? '重新连接高德' : '应用配置'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export type Entry = Pick<Visit, 'feedback' | 'note' | 'next' | 'hypothesis'> & VisitResult

type CheckinProps = Close & {
  place: Place
  point: string
  productName: string
  purpose: Entry['purpose']
  guide?: MeetingGuide
  hypothesis?: Visit['hypothesis']
  save: (entry: Entry) => void
}

export function Checkin({
  place,
  point,
  productName,
  purpose,
  guide,
  hypothesis,
  save,
  close,
}: CheckinProps) {
  const formId = useId()
  const [counts, setCounts] = useState(['', '0', '0'])
  const [feedback, setFeedback] = useState(guide ? '新发现' : '暂无反馈')
  const [note, setNote] = useState('')
  const [next, setNext] = useState('')
  const [tried, setTried] = useState(false)
  const [draft, setDraft] = useState(hypothesis?.text ?? '')
  const text = draft.trim()
  const origin = hypothesis && text === hypothesis.text ? hypothesis.origin : '我的判断'
  const original: Pick<Visit, 'hypothesis'> = text ? { hypothesis: { text, origin } } : {}
  const needsEvidence = feedback === '支持假设' && (!text || !note.trim())
  const privacyHint = [note, text, next].some(mayIdentify) && (
    <small role="status" className="problem">可能含联系方式或具体地址。请先匿名化，导出的复盘会包含你写下的内容。</small>
  )
  const assumption = hypothesis && (
    <label>
      原假设 · {origin}（可改或清空）
      <input maxLength={160} value={draft} onChange={(event) => setDraft(event.target.value)}
        placeholder="出发前想验证的判断" />
      {needsEvidence && <small className="problem">请写明假设和支持它的具体经历。</small>}
    </label>
  )
  const subtitle = (place.source === 'demo' ? '演示记录 · ' : '高德选点 · ') +
    (place.name === point ? point : place.name + ' / ' + point)
  const submit = (disabled: boolean) => (
    <button form={formId} disabled={disabled || needsEvidence} className="primary full">
      <MapPin /> 保存到今日足迹
    </button>
  )
  if (purpose === 'conversation') {
    if (!guide) return null
    return (
      <Modal title="记下见闻" subtitle={subtitle + ' · ' + productName + ' · ' + guide.goal}
        close={close} footer={submit(!note.trim())}>
        <p className="note">{guide.recap}</p>
        <form id={formId} onSubmit={(e) => {
          e.preventDefault()
          if (note.trim() && !needsEvidence) save({
            purpose, goal: guide.goal, question: guide.followUp, feedback, note: note.trim(), next: next.trim(), ...original,
            ...(guide.example && tried ? { tried: true } : {}),
          })
        }}>
          {assumption}
          <label>
            现场反馈
            <select value={feedback} onChange={(e) => setFeedback(e.target.value)}>
              {['新发现', '反例', ...(hypothesis ? ['支持假设'] : []), '现有做法够用', '愿意再聊', '当下没空', '明确拒绝'].map((tag) => (
                <option key={tag}>{tag}</option>
              ))}
            </select>
          </label>
          <label>
            {feedback === '反例' ? '这条反例说明了什么？' : '一条新发现'}
            <textarea
              required rows={3} maxLength={320} value={note} onChange={(e) => setNote(e.target.value)}
              placeholder="只记具体经历或匿名原话，隐去人名和联系方式"
            />
          </label>
          <label>
            下一步（可选）
            <textarea rows={2} maxLength={140} value={next} onChange={(e) => setNext(e.target.value)}
              placeholder="还有什么需要核实？" />
          </label>
          {privacyHint}
          {guide.example && (
            <label className="trial-check">
              <input type="checkbox" checked={tried} onChange={(e) => setTried(e.target.checked)} />
              对方自愿完成了 30 秒体验
            </label>
          )}
          <small>只保存见闻，不计入推广或调研数字。分享前请去掉身份信息。</small>
        </form>
      </Modal>
    )
  }
  const research = purpose === 'research'
  const fields = research ? ['触达人数', '需求证据条数'] : ['触达人数', '体验人数', '有效线索']
  const [reach, trialsOrEvidence, leads] = counts.map((n) => (n.trim() === '' ? NaN : Number(n)))
  const result: VisitResult = research
    ? { purpose, reach, evidenceCount: trialsOrEvidence }
    : { purpose, reach, trials: trialsOrEvidence, leads }
  const problem = research
    ? validateResearchCounts(reach, trialsOrEvidence)
    : validateCounts(reach, trialsOrEvidence, leads)
  return (
    <Modal
      title={research ? '记录市场调研' : '记录推广体验'}
      subtitle={subtitle}
      close={close}
      footer={submit(!!problem)}
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault()
          if (!problem && !needsEvidence) save({ ...result, feedback, note: note.trim(), next: next.trim(), ...original })
        }}
      >
        <div className="columns">
          {fields.map((label, i) => (
            <label key={label}>
              {label}
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                required
                value={counts[i]}
                placeholder="0"
                onChange={(e) => setCounts(counts.map((n, j) => (j === i ? e.target.value : n)))}
              />
            </label>
          ))}
        </div>
        {problem && counts[0] ? (
          <small role="alert" className="problem">
            {problem}
          </small>
        ) : research ? (
          <small>同意交流才计为触达。具体经历、现场观察或反例按条记录，一人可提供多条证据。</small>
        ) : (
          <small>有效线索指明确同意后续联系的人。只观察未交谈，可记 0 人。</small>
        )}
        {assumption}
        <label>
          现场反馈
          <select value={feedback} onChange={(e) => setFeedback(e.target.value)}>
            {[
              '暂无反馈',
              '愿意再聊',
              research ? '现有做法够用' : '希望试用',
              ...(research ? ['反例'] : []),
              ...(hypothesis ? ['支持假设'] : []),
              '场景不符',
              '当下没空',
              '场地受限',
              '明确拒绝',
            ].map((tag) => (
              <option key={tag}>{tag}</option>
            ))}
          </select>
        </label>
        <label>
          {research ? '需求证据或现场原声' : '一句现场原声'}
          <textarea
            rows={2}
            maxLength={320}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="只记匿名反馈，不填姓名、电话或客户资料"
          />
        </label>
        <label>
          下一步
          <input
            maxLength={140}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            placeholder={research ? '例如，再访谈一位使用不同方法的人' : '例如，周四带上脱敏的门店交接样例'}
          />
        </label>
        {privacyHint}
      </form>
    </Modal>
  )
}

export function Qianyu({
  product,
  place,
  other,
  insight,
  save,
  close,
}: Close & { product: Product; place: Place; other?: Place; insight: string; save: (s: string) => void }) {
  const [draft, set] = useState(insight)
  const prompts = promptsFor(product, place, other)
  return (
    <Modal
      close={close}
      title="用高德千舆验证选点"
      subtitle="逐轮复制到同一个千舆对话，等上一轮就绪再发下一轮。仅手动传递，发送前检查产品资料。"
    >
      <a className="secondary full" href="https://lbsai.amap.com/" target="_blank" rel="noreferrer">
        打开高德千舆 <ArrowUpRight />
      </a>
      {prompts.map((prompt, i) => (
        <div className="prompt" key={i}>
          <div className="row">
            <h3>
              {i + 1} · {['核实地标与样本', '比较场景与限制', '制定验证计划'][i]}
            </h3>
            <CopyText value={prompt} />
          </div>
          <p>{prompt}</p>
        </div>
      ))}
      <label>
        {place.name} · 手动回填结论
        <textarea
          rows={3}
          maxLength={500}
          placeholder="记录核实过的场所、限制与下一步，保存到本产品的该地点。"
          value={draft}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <button className="primary full" onClick={() => save(draft.trim())}>
        <FileText />
        保存选点笔记
      </button>
    </Modal>
  )
}

export function Rehearsal({
  card,
  guide,
  product,
  context,
  close,
  record,
  simulate,
  research,
}: Close & {
  card: Strategy; guide?: MeetingGuide; product?: Product; context: string
  research: boolean; record: () => void; simulate: () => void
}) {
  const [trial, set] = useState<'waiting' | 'active' | 'done'>('waiting')
  const afterTrial = useRef<HTMLDivElement>(null)
  const invite = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (trial !== 'done') return
    afterTrial.current?.focus({ preventScroll: true })
    afterTrial.current?.scrollIntoView({ block: 'center' })
  }, [trial])
  const { opening, question, trial: example } = dialogueScript(card, product, guide)
  const prompts = [
    ['一句开场', opening],
    ['一个追问', question],
    [guide ? '复盘提示' : research ? '寻找反例' : '听完再问',
      guide?.recap ?? (research ? card.next : '什么情况下，您觉得原来的办法就够用？')],
  ]
  return (
    <Modal title={trial === 'active' ? '一起试试看' : '见面提词卡'} close={close}
      subtitle={trial === 'active' ? '可以随时结束。不会保存试用操作。' : context + (guide ? ' · ' + guide.goal : '')}
      footer={(
        <div className="actions field-cue-controls">
          {trial === 'active'
            ? <button className="secondary" onClick={() => set('done')}>结束体验</button>
            : <CopyText value={prompts.map(([, body]) => body).join('\n')} label="复制全稿" />}
          <button className="primary" onClick={record}>{guide ? '记下见闻' : '记录见面'}</button>
        </div>
      )}>
      {trial !== 'active' && <div className="row rehearsal-top">
        {example && product ? <button className="link" onClick={() => {
          invite.current?.focus({ preventScroll: true })
          invite.current?.scrollIntoView({ block: 'center' })
        }}>怎么邀请体验 ↓</button> : <small>现在不方便，可以改天再聊。</small>}
        <button className="link" onClick={simulate}>先预演</button>
      </div>}
      {trial !== 'active' && prompts.map(([label, body]) => (
        <div className="cue" key={label}>
          <small>{label}</small>
          <p>{body}</p>
        </div>
      ))}
      {example && product && (
        <div className="trial-reveal" tabIndex={-1} ref={invite}>
          {trial === 'active' ? (
            <Trial product={product} example={example} stop={() => set('done')} />
          ) : (
            <>
              {trial === 'done' && <div className="after-trial" role="status" ref={afterTrial} tabIndex={-1}>
                <b>体验已结束</b>
                <p>和您上次的做法相比，哪一步让您不想用？</p>
                {!guide && !research && <small>经对方允许再问 · {card.next}</small>}
                <small>按现场实际情况记录，体验不会自动计数。</small>
              </div>}
              <p>“{invitation}”</p>
              <button className="secondary full consent" onClick={() => set('active')}>
                对方已同意，{trial === 'done' ? '再试' : '开始'} 30 秒体验
              </button>
            </>
          )}
        </div>
      )}
    </Modal>
  )
}
