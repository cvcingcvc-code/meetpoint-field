import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Footprints, Map as MapIcon, Settings2, X, Zap } from 'lucide-react'
import { CityMap } from './CityMap'
import { ApiDialog, Checkin, ProductDialog, Qianyu, Rehearsal, type Entry } from './Dialogs'
import { Plan, Compare, Daily } from './Panels'
import { products, places, emptyApi } from './data'
import { buildStrategy, requestStrategy, interview } from './strategy'
import { filterVisits, localDate } from './visits'
import { useAmap } from './useAmap'
import type { ApiConfig, Place, Product, Strategy, Visit } from './types'

type Dialog = 'api' | 'product' | 'compare' | 'qianyu' | 'record' | 'practice' | null
type Profile = { active: string; custom: Product[] }
function useLocal<T>(key: string, initial: T) {
  const [value, update] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null') ?? initial
    } catch {
      return initial
    }
  })
  const [failed, fail] = useState(false)
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
      fail(false)
    } catch {
      fail(true)
    }
  }, [key, value])
  return [value, update, failed] as const
}

function App() {
  const [profile, setProfile, badProfile] = useLocal<Profile>('field.products', {
    active: products[0].id,
    custom: [],
  })
  const [visits, save, badVisits] = useLocal<Visit[]>('field.visits', [])
  const [notes, setNotes, badNotes] = useLocal<Record<string, string>>('field.notes', {})
  const [last, setLast, badLast] = useLocal('field.demo', places[0].id)
  const product = [...products, ...profile.custom].find((p) => p.id === profile.active) || products[0]
  const [api, setApi] = useState(emptyApi)
  const [place, setPlace] = useState(places.find((p) => p.id === last) || places[0])
  const [recent, setRecent] = useState<Place[]>([])
  const [dialog, open] = useState<Dialog>(null)
  const [daily, setDaily] = useState(false)
  const [date, changeDate] = useState('')
  const [today, setToday] = useState(localDate)
  const [source, changeSource] = useState<Place['source']>('demo')
  const [notice, warn] = useState('')
  const [index, pick] = useState(0)
  const [focused, setFocused] = useState(false)
  const [other, setOther] = useState<Place>()
  const [generated, setGenerated] = useState<{ local: Strategy; result?: Strategy }>()
  const [purpose, setPurpose] = useState<'research' | 'pitch'>('pitch')
  const close = () => open(null)
  const local = useMemo(() => buildStrategy(place, product), [place, product])
  const modelOn = purpose === 'pitch' && !!api.apiKey && !!local.micro.length
  const ready = modelOn && generated?.local === local
  const base = (ready && generated.result) || local
  const card = useMemo(
    () => (purpose === 'pitch' ? base : interview(place, product, local)),
    [purpose, base, product, place, local],
  )
  const focus = card.micro[index] || card.micro[0]
  const ai = !modelOn
    ? '本地策略'
    : !ready
      ? '模型生成中'
      : generated.result
        ? '模型辅助'
        : '模型不可用，已用本地策略'
  const choices = place.source === 'demo' ? places.filter((p) => p.city === place.city) : recent
  const noteKey = product.id + '/' + place.id
  const archive = filterVisits(visits, date || today, product.id, source)
  const current = filterVisits(visits, today, product.id, place.source)
  const here = current.filter((v) => v.placeId === place.id)
  const back = () => {
    setDaily(false)
    close()
    if (window.innerWidth <= 900) window.scrollTo(0, 0)
  }
  const showDaily = () => {
    setDaily(true)
    changeSource(place.source)
    changeDate('')
    close()
    if (window.innerWidth <= 900)
      requestAnimationFrame(() => document.querySelector('aside')?.scrollIntoView())
  }
  function choose(next: Place) {
    setPlace(next)
    setFocused(false)
    pick(0)
    back()
    setOther(undefined)
    changeSource(next.source)
    if (next.source === 'amap')
      setRecent((prev) => [next, ...prev.filter((p) => p.id !== next.id)].slice(0, 6))
    else setLast(next.id)
  }
  const map = useAmap(api, place, focused ? focus : undefined, daily ? archive : null, choose, warn)
  const switching = map.status === 'ready' && place.source !== 'amap'
  const trail = daily && source === place.source ? archive : null
  const disabled = map.busy || map.status === 'loading' || switching
  useEffect(() => {
    const tick = () => setToday(localDate())
    const timer = setInterval(tick, 15000)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', tick)
    }
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => warn(''), 6500)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    setGenerated(undefined)
    if (!modelOn || (api.amapKey && place.source === 'demo' && map.status !== 'failed')) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      requestStrategy(place, product, api, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) setGenerated({ local, result })
        })
        .catch(() => {
          if (!controller.signal.aborted) setGenerated({ local })
        })
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [local, api, place, product, modelOn, map.status])

  function configure(next: ApiConfig) {
    if (next.amapKey !== api.amapKey || next.securityJsCode !== api.securityJsCode) {
      setRecent([])
      choose(places.find((p) => p.id === last) || places[0])
    }
    setApi(next)
    close()
  }
  function selectProduct(next: Product) {
    setProfile({
      active: next.id,
      custom: next.id.startsWith('custom-')
        ? [next, ...profile.custom.filter((p) => p.id !== next.id)]
        : profile.custom,
    })
    pick(0)
    setFocused(false)
    back()
  }
  function locate(v: Visit) {
    if (v.source === 'amap') {
      if (map.status !== 'ready') {
        warn('请先连接高德地图，再定位这条实地记录。')
        return
      }
      map.locate(v)
    } else if (map.status === 'ready') {
      warn('请先在连接服务中清除高德配置，再查看演示点位。')
    } else choose(places.find((p) => p.id === v.placeId) || places[0])
  }
  function record(entry: Entry) {
    if (!recording || recording.place !== place) {
      close()
      warn('位置已更新，请确认后重新记录。')
      return
    }
    const now = new Date()
    const point = recording.card.micro.find((m) => m.name === recording.point) || place
    const v: Visit = {
      id: crypto.randomUUID?.() || 'visit-' + Date.now(),
      date: localDate(now),
      time: now.toTimeString().slice(0, 8),
      productId: product.id,
      productName: product.name,
      source: place.source,
      placeId: place.id,
      areaName: place.name,
      spotName: point.name,
      city: place.city,
      district: place.district,
      lng: point.lng ?? place.lng,
      lat: point.lat ?? place.lat,
      x: place.x,
      y: place.y,
      opening: (purpose === 'pitch' ? '体验邀请 · ' : '市场调研 · ') + recording.card.opening,
      ...entry,
    }
    save((prev) => [...prev, v])
    setToday(v.date)
    showDaily()
  }
  const mapStatus =
    map.status === 'loading'
      ? '连接中'
      : map.status === 'ready'
        ? '高德地图'
        : map.status === 'failed'
          ? '已回退演示'
          : '演示模式'
  const [recording, snapshot] = useState<{ place: Place; card: Strategy; point: string }>()
  function launch(key: 'record' | 'qianyu' | 'practice') {
    if (key === 'qianyu') setOther(choices.find((p) => p.id !== place.id))
    if (key === 'record' || key === 'practice') snapshot({ place, card, point: focus?.name || place.name })
    open(key)
  }
  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 44 44" aria-hidden="true">
            <rect x="1" y="1" width="42" height="42" rx="14" fill="#125647" />
            <path d="M10 19a9 9 0 1 1 18 0c0 6-9 14-9 14S10 25 10 19Z" fill="#fafcf9" />
            <circle cx="19" cy="19" r="4" fill="#125647" />
            <path d="M23 22a6 6 0 1 1 12 0c0 5-6 10-6 10s-6-5-6-10" fill="#ff8356" />
          </svg>
          <div>
            见一面<small>MeetPoint AI</small>
          </div>
        </div>
        <nav>
          <button className={!daily ? 'on' : ''} onClick={back}>
            <MapIcon />
            选点地图
          </button>
          <button className={daily ? 'on' : ''} onClick={showDaily}>
            <Footprints />
            今日足迹 <span>{current.length}</span>
          </button>
        </nav>
        <div className="connect">
          <span className={place.source === 'amap' ? 'live' : ''}>{mapStatus}</span>
          <button className="icon" title="连接服务" aria-label="连接服务" onClick={() => open('api')}>
            <Settings2 />
          </button>
        </div>
      </header>
      <main>
        <div className="left">
          <div className="brief">
            <button className="switch" aria-label="切换产品" onClick={() => open('product')}>
              <span className="avatar" style={{ background: product.color }}>
                <Zap />
              </span>
              <span>
                <small>推广产品</small>
                <b>{product.name}</b>
              </span>
              <ChevronDown />
            </button>
            <div className="positioning">
              <b>{product.tagline}</b>
              <small>{product.audience}</small>
            </div>
            <div className="seg">
              <button
                className={purpose === 'pitch' ? 'chosen' : ''}
                onClick={() => {
                  setPurpose('pitch')
                  pick(0)
                  setFocused(false)
                  back()
                }}
              >
                推广体验
              </button>
              <button
                className={purpose === 'research' ? 'chosen' : ''}
                onClick={() => {
                  setPurpose('research')
                  pick(0)
                  setFocused(false)
                  back()
                }}
              >
                市场调研
              </button>
            </div>
          </div>
          <CityMap
            {...map}
            trail={trail}
            place={place}
            product={product}
            choose={choose}
            openApi={() => open('api')}
            compare={() => open('compare')}
          />
        </div>
        <aside>
          {daily ? (
            <Daily
              product={product}
              visits={archive}
              date={date || today}
              today={today}
              source={source}
              changeDate={changeDate}
              changeSource={changeSource}
              remove={(id) => save((prev) => prev.filter((v) => v.id !== id))}
              locate={locate}
              back={back}
            />
          ) : (
            <Plan
              key={place.id + product.id + purpose}
              place={place}
              card={card}
              index={index}
              setIndex={(i) => {
                pick(i)
                setFocused(true)
              }}
              ai={ai}
              insight={notes[noteKey]}
              open={launch}
              research={purpose === 'research'}
              count={here.length}
              disabled={disabled}
              lastVisit={here[here.length - 1]}
            />
          )}
        </aside>
      </main>
      {(badVisits || badProfile || badNotes || badLast) && (
        <p className="save-error">本地存储不可用，请在关闭前下载日报。</p>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button aria-label="关闭通知" onClick={() => warn('')}>
            <X />
          </button>
        </div>
      )}
      {dialog === 'api' && <ApiDialog api={api} save={configure} close={close} />}
      {dialog === 'product' && (
        <ProductDialog product={product} custom={profile.custom} save={selectProduct} close={close} />
      )}
      {dialog === 'compare' && (
        <Compare
          place={place}
          product={product}
          choices={choices}
          choose={choose}
          close={close}
          verify={(p) => {
            setOther(p)
            open('qianyu')
          }}
        />
      )}
      {dialog === 'qianyu' && (
        <Qianyu
          place={place}
          product={product}
          other={other}
          insight={notes[noteKey] || ''}
          close={close}
          save={(s) => {
            setNotes({ ...notes, [noteKey]: s })
            close()
          }}
        />
      )}
      {dialog === 'practice' && recording && (
        <Rehearsal
          research={purpose === 'research'}
          card={recording.card}
          close={close}
          record={() => open('record')}
        />
      )}
      {dialog === 'record' && recording && (
        <Checkin place={recording.place} point={recording.point} save={record} close={close} />
      )}
    </div>
  )
}
export default App
