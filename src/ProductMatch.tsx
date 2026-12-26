import { ArrowUpRight, Check } from 'lucide-react'
import { useRef } from 'react'
import { Modal } from './Dialogs'
import { rankProducts } from './strategy'
import type { Place, Product } from './types'

type Props = {
  place: Place
  products: Product[]
  active: string
  choose: (product: Product) => void
  close: () => void
}

export function ProductMatch({ place, products, active, choose, close }: Props) {
  const cards = useRef<HTMLDivElement>(null)
  const rows = rankProducts(place, products)
  const source = place.source === 'demo' ? '模拟场所' : '高德周边检索 · ' + place.queriedAt
  const hasPoints = rows.some(row => row.eligible)
  return (
    <Modal
      title="这里适合推什么"
      subtitle={`${place.city} · ${place.name}　${source} · ${place.radius} m 内 ${place.rawPois.length} 处样本`}
      close={close}
    >
      <p className={hasPoints ? 'note' : 'warning'}>
        {!hasPoints
          ? '场所依据不足，暂不排名。先确认场所用途与接待许可，再决定带哪款产品。'
          : rows.some((item) => item.tied)
            ? '同分并列，按能约到的角色和想验证的问题选择。试访优先级只用于排序。'
            : '同一批样本，按试访优先级排序。见面前请核实对方职责和场地许可。'}
      </p>
      {hasPoints && (
        <div className="match-jump" role="group" aria-label="按试访优先级查看产品详情">
          {rows.map(({ product, card, tied, eligible }, index) => (
            <button
              key={product.id}
              aria-label={`查看 ${product.name}，${eligible ? (tied ? '并列' : '') + card.score + ' 分' : '待核实'}`}
              onClick={() => {
                const target = cards.current?.children[index] as HTMLElement | undefined
                target?.focus({ preventScroll: true })
                target?.scrollIntoView({ block: 'start' })
              }}
            >
              <span>{product.name}</span>
              <b>{eligible ? (tied ? '并列 ' : '') + card.score + ' 分' : '待核实'}</b>
            </button>
          ))}
        </div>
      )}
      <div className="match-grid" ref={cards}>
        {rows.map(({ product, card, rank, tied }) => (
          <section key={product.id} className="match-card" tabIndex={-1} aria-label={product.name}>
            <div className="row">
              <h3><span style={{ backgroundColor: product.color }} />{product.name}</h3>
              {rank && <small>{tied && '并列'}第 {rank} 名</small>}
            </div>
            <div className="match-score">
              <b>{rank ? card.score + ' 分' : '待核实'}</b>
              <small>{card.evidence}</small>
            </div>
            <p>{card.people}</p>
            <h4>想验证的问题</h4>
            <p>{card.question}</p>
            <h4>体验目标</h4>
            <p>{product.tagline}。先听对方的做法，同意后再从提词卡开始 30 秒体验。</p>
            <button
              className={active === product.id ? 'secondary' : 'primary'}
              aria-label={'选用 ' + product.name}
              onClick={() => choose(product)}
            >
              {active === product.id ? <><Check /> 继续使用</> : <>选用这款 <ArrowUpRight /></>}
            </button>
          </section>
        ))}
      </div>
      <small>场所不能证明人群或需求，分数不代表转化概率。实际结果以手动打卡为准。</small>
    </Modal>
  )
}
