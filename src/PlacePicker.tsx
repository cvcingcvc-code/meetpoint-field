import { ChevronRight, MapPin } from 'lucide-react'
import { Modal } from './Dialogs'
import type { SearchPrompt } from './mapSearch'

export function PlacePicker({ prompt }: { prompt: SearchPrompt }) {
  const cancel = () => prompt.select()
  return (
    <Modal title="核对高德地点" subtitle={prompt.shortened
      ? `“${prompt.query}”未命中。已在同城用地标名补查，请核对区名和地址再选点。`
      : `“${prompt.query}” · 请核对所在城市和地址，选定后再分析周边。`} close={cancel}>
      <div className="place-options">
        {prompt.options.map((option, i) => (
          <button key={i} onClick={() => prompt.select(option)}>
            <MapPin />
            <span>
              <b>{option.name}</b>
              <small>{[option.city, option.district, option.address].filter(Boolean).join(' · ') || '高德未返回地址'}</small>
              <small>{option.type.split(';').pop()}　{option.location.lng.toFixed(5)}, {option.location.lat.toFixed(5)}</small>
              {option.conflict && <strong>与搜索区域不同，请确认是否切换</strong>}
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
      <button className="secondary full" onClick={cancel}>{prompt.initial ? '暂不连接，保留演示' : '取消，保留当前选点'}</button>
    </Modal>
  )
}
