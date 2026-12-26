import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUpRight, Check, Copy, FileText, MapPin, Plus, X } from 'lucide-react'
import { emptyApi, products } from './data'
import { promptsFor } from './qianyu'
import { validateCounts, validateResearchCounts } from './visits'
import type { ApiConfig, Place, Product, Strategy, Visit, VisitResult } from './types'

type Close = { close: () => void }
export function Modal({
  title,
  subtitle,
  close,
  children,
}: Close & { title: string; subtitle: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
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
      <div className="modal-inside">
        <div className="row">
          <h2 id="modal-title">{title}</h2>
          <button className="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <p className="sub">{subtitle}</p>
        {children}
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
}: Close & { product: Product; custom: Product[]; save: (p: Product) => void }) {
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
      title={draft ? '产品档案' : '今天推广什么？'}
      subtitle="切换产品后，地图上的推荐顺序和开场问题会一起更新。"
      close={close}
    >
      {!draft ? (
        <>
          {[...products, ...custom].map((p) => (
            <div key={p.id} className="product-option">
              <button onClick={() => save(p)}>
                <span className="avatar" style={{ background: p.color }}>
                  {p.name[0]}
                </span>
                <span>
                  <b>{p.name}</b>
                  <small>{p.tagline}</small>
                </span>
                {p.id === product.id && <Check />}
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

export function ApiDialog({ api, save, close }: Close & { api: ApiConfig; save: (a: ApiConfig) => void }) {
  const [draft, set] = useState(api)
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
  const incomplete = draft.apiKey && (!draft.model || !draft.baseURL)
  return (
    <Modal
      title="连接服务"
      subtitle="密钥仅在当前页面内存中使用，刷新即清除。请使用限制域名或额度的测试密钥。"
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save(draft)
        }}
      >
        <h3>高德地图 · JS API 2.0</h3>
        {field('amapKey', 'Web 端 Key', '留空使用城市示意图', true)}
        {field('securityJsCode', '安全密钥 securityJsCode', '与 Web 端 Key 配对', true)}
        <small>
          两项留空或只填一项时使用演示地图。连接高德需同时填写两项，并从白名单内的 HTTP(S)
          地址打开。高德会收到搜索词和选点坐标。
        </small>
        <h3>可选 · 兼容 Chat Completions 的模型</h3>
        {field('baseURL', '接口地址', 'https://服务域名/v1')}
        <div className="columns">
          {field('model', '模型名称', '服务商提供的模型 ID')}
          {field('apiKey', 'API Key', '留空使用本地策略', true)}
        </div>
        <small>
          启用后，产品资料与场景描述将发送给指定服务。不会附带走访原声或位置坐标。请确认接口可信并支持浏览器跨域。
        </small>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => save(emptyApi)}>
            清除配置
          </button>
          <button className="primary" disabled={!!incomplete}>
            应用配置
          </button>
        </div>
      </form>
    </Modal>
  )
}

export type Entry = Pick<Visit, 'reach' | 'feedback' | 'note' | 'next'> & VisitResult
export function Checkin({
  place,
  point,
  purpose,
  save,
  close,
}: Close & { place: Place; point: string; purpose: Entry['purpose']; save: (entry: Entry) => void }) {
  const [counts, setCounts] = useState(['', '0', '0'])
  const [feedback, setFeedback] = useState('暂无反馈')
  const [note, setNote] = useState('')
  const [next, setNext] = useState('')
  const research = purpose === 'research'
  const fields = research ? ['触达人数', '需求证据条数'] : ['触达人数', '体验人数', '有效线索']
  const [reach, trialsOrEvidence, leads] = counts.map((n) => (n.trim() === '' ? NaN : Number(n)))
  const result: VisitResult = research
    ? { purpose, evidenceCount: trialsOrEvidence }
    : { purpose, trials: trialsOrEvidence, leads }
  const problem = research
    ? validateResearchCounts(reach, trialsOrEvidence)
    : validateCounts(reach, trialsOrEvidence, leads)
  return (
    <Modal
      title={research ? '记录市场调研' : '记录推广体验'}
      subtitle={(place.source === 'demo' ? '演示记录 · ' : '') + place.name + ' / ' + point}
      close={close}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!problem) save({ reach, ...result, feedback, note: note.trim(), next: next.trim() })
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
        <label>
          现场反馈
          <select value={feedback} onChange={(e) => setFeedback(e.target.value)}>
            {[
              '暂无反馈',
              '愿意再聊',
              research ? '现有做法够用' : '希望试用',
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
        <button disabled={!!problem} className="primary full">
          <MapPin />
          保存到今日足迹
        </button>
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
  close,
  record,
  research,
}: Close & { card: Strategy; research: boolean; record: () => void }) {
  return (
    <Modal title="见面提词卡" subtitle="先听回答，再决定是否演示。对方不方便时就到这里。" close={close}>
      {[
        ['先问一句', card.opening],
        [research ? '追问具体做法' : '获得同意，演示 30 秒', card.demo],
        [research ? '寻找反例' : '邀请下一步', card.next],
      ].map(([label, body]) => (
        <div className="cue" key={label}>
          <small>{label}</small>
          <p>{body}</p>
        </div>
      ))}
      <div className="actions">
        <CopyText value={[card.opening, card.demo, card.next].join('\n')} label="复制全稿" />
        <button className="primary" onClick={record}>
          记录见面
        </button>
      </div>
    </Modal>
  )
}
