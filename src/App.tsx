import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Footprints, Map as MapIcon, Settings2, X, Zap } from 'lucide-react'
import { CityMap } from './CityMap'
import { mapAvailability } from './amapSession'
import { DailyPlanner } from './DailyPlanner'
import { ApiDialog, Checkin, ProductDialog, Qianyu, Rehearsal, type Entry } from './Dialogs'
import {
  candidateIndex,
  captureRecording,
  planDestination,
  restoreSelection,
  visitDestination,
  type Destination,
} from './location'
import { Plan, Compare, Daily } from './Panels'
import { makeStop, planKey, readPlan, type PlanStop } from './planning'
import { products, places, emptyApi } from './data'
import { buildStrategy, requestStrategy, interview } from './strategy'
import { filterVisits, localDate, visitResult } from './visits'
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
  const [plans, setPlans, badPlans] = useLocal<Record<string, unknown>>('field.plans', {})
  const product = [...products, ...profile.custom].find((p) => p.id === profile.active) || products[0]
  const [api, setApi] = useState(emptyApi)
  const [place, setPlace] = useState(places.find((p) => p.id === last) || places[0])
  const [recent, setRecent] = useState<Place[]>([])
  const [dialog, setDialog] = useState<Dialog>(null)
  const [recording, snapshot] = useState<ReturnType<typeof captureRecording>>()
  const [daily, setDaily] = useState(false)
  const [date, changeDate] = useState('')
  const [today, setToday] = useState(localDate)
  const [source, changeSource] = useState<Place['source']>('demo')
  const [notice, warn] = useState('')
  const [selectedSpot, selectSpot] = useState<string | null>('')
  const [other, setOther] = useState<Place>()
  const [generated, setGenerated] = useState<{ local: Strategy; result?: Strategy }>()
  const [purpose, setPurpose] = useState<Entry['purpose']>('pitch')
  const close = () => setDialog(null)
  function open(next: Exclude<Dialog, null>) {
    cancelPending()
    setDialog(next)
  }
  const local = useMemo(() => buildStrategy(place, product), [place, product])
  const modelOn = purpose === 'pitch' && !!api.apiKey && !!local.micro.length
  const ready = modelOn && generated?.local === local
  const base = (ready && generated.result) || local
  const card = useMemo(
    () => (purpose === 'pitch' ? base : interview(place, product, local)),
    [purpose, base, product, place, local],
  )
  // 推广与调研可能以不同顺序展示同一组候选点。
  const index = candidateIndex(card.micro, selectedSpot)
  const focus = card.micro[index]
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
  const here = current.filter((v) => v.placeId === place.id && visitResult(v).purpose === purpose)
  const planSource = daily ? source : place.source
  const todayPlanKey = planKey(today, product.id, planSource)
  function back() {
    cancelPending()
    setDaily(false)
    close()
    if (window.innerWidth <= 900) window.scrollTo(0, 0)
  }
  const showDaily = () => {
    cancelPending()
    setDaily(true)
    changeSource(place.source)
    changeDate('')
    close()
    if (window.innerWidth <= 900)
      requestAnimationFrame(() => document.querySelector('aside')?.scrollIntoView())
  }
  // 首查只更新地图，保留当前弹窗、编辑草稿和日报的来源筛选。
  function showPlace(next: Place, spotName: string | null = '') {
    setPlace(next)
    selectSpot(spotName)
    setOther(undefined)
    if (next.source === 'amap')
      setRecent((prev) => [next, ...prev.filter((p) => p.id !== next.id)].slice(0, 6))
    else setLast(next.id)
  }
  function choose(next: Place, spotName: string | null = '') {
    showPlace(next, spotName)
    changeSource(next.source)
    back()
  }
  const map = useAmap(api, place, selectedSpot ? focus : undefined, daily ? archive : null, {
    onInitial: showPlace,
    onPlace: choose,
    onNotice: warn,
  })
  const { connecting, disabled } = mapAvailability(map.status, map.busy, place.source)
  const trail = daily && source === place.source ? archive : null
  function cancelPending() {
    // 首次连接仍在读取选点时，演示页的操作不能中断初始化。
    if (place.source === 'amap') map.cancelQuery()
  }
  useEffect(() => {
    const tick = () => {
      const next = localDate()
      if (today !== next) {
        if (place.source === 'amap') map.cancelQuery()
        setToday(next)
      }
    }
    const timer = setInterval(tick, 15000)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', tick)
    }
  }, [today, place.source, map.cancelQuery])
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
    selectSpot('')
    back()
  }
  function switchPurpose(next: Entry['purpose']) {
    selectSpot(selectedSpot === null ? null : focus?.name ?? '')
    setPurpose(next)
    back()
  }
  function locateStop(stop: PlanStop) {
    locate(planDestination(stop))
  }
  function locateVisit(visit: Visit) {
    locate(visitDestination(visit, visitResult(visit).purpose))
  }
  function locate(target: Destination) {
    if (connecting) {
      warn('地图正在连接，请稍后再定位。')
      return
    }
    cancelPending()
    function restore(next: Place) {
      if (today !== localDate()) {
        setToday(localDate())
        warn('日期已切换，请重新选择走访地点。')
        return
      }
      const selection = restoreSelection(target, next, buildStrategy(next, product).micro)
      if (!selection) {
        warn('未找到原候选点，已保留当前选点。请重新确认走访地点。')
        return
      }
      choose(selection.place, selection.spotName)
      if (selection.purpose) setPurpose(selection.purpose)
    }
    if (target.source === 'amap') {
      if (map.status !== 'ready') {
        warn('请先连接高德地图，再定位实地点位。')
        return
      }
      if (!target.center) {
        warn('无法还原选点中心，请重新选点。')
        return
      }
      map.locate(target.center, restore)
    } else if (map.status === 'ready') {
      warn('请先在连接服务中清除高德配置，再查看演示点位。')
    } else {
      const next = places.find((p) => p.id === target.placeId)
      if (next) restore(next)
      else warn('未找到原演示地点，已保留当前选点。')
    }
  }
  function record(entry: Entry) {
    if (
      !recording ||
      recording.place !== place ||
      recording.productId !== product.id ||
      recording.purpose !== purpose ||
      recording.purpose !== entry.purpose
    ) {
      close()
      warn('产品、位置或用途已更新，请确认后重新记录。')
      return
    }
    const now = new Date()
    const { point } = recording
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
      spotKind: recording.spotKind,
      city: place.city,
      district: place.district,
      lng: point.lng ?? place.lng,
      lat: point.lat ?? place.lat,
      x: place.x,
      y: place.y,
      opening: recording.card.opening,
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
  function launch(key: 'record' | 'qianyu' | 'practice') {
    if (key === 'qianyu') setOther(choices.find((p) => p.id !== place.id))
    if (key === 'record' || key === 'practice') {
      const next = captureRecording(place, product.id, card, selectedSpot, purpose)
      if (!next) {
        warn('原候选点已更新，请重新选择走访地点。')
        return
      }
      snapshot(next)
    }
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
                onClick={() => switchPurpose('pitch')}
              >
                推广体验
              </button>
              <button
                className={purpose === 'research' ? 'chosen' : ''}
                onClick={() => switchPurpose('research')}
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
          {(!daily || !date || date === today) && (
            <DailyPlanner
              key={todayPlanKey}
              date={today}
              productName={product.name}
              source={planSource}
              plan={readPlan(plans[todayPlanKey], planSource)}
              visits={daily ? archive : current}
              candidate={!daily && focus ? makeStop(place, focus.name, card.peak) : undefined}
              connecting={connecting}
              disabled={disabled}
              onOpen={() => {
                cancelPending()
                if (!daily && focus) selectSpot(focus.name)
              }}
              save={(plan) => setPlans((prev) => ({ ...prev, [todayPlanKey]: plan }))}
              locate={locateStop}
              back={back}
            />
          )}
          {daily ? (
            <Daily
              product={product}
              visits={archive}
              date={date || today}
              today={today}
              source={source}
              changeDate={(value) => {
                cancelPending()
                changeDate(value)
              }}
              changeSource={(value) => {
                cancelPending()
                changeSource(value)
              }}
              remove={(id) => {
                cancelPending()
                save((prev) => prev.filter((v) => v.id !== id))
              }}
              locate={locateVisit}
              onPreview={cancelPending}
              back={back}
            />
          ) : (
            <Plan
              key={place.id + product.id + purpose}
              place={place}
              card={card}
              index={index}
              setIndex={(i) => {
                cancelPending()
                selectSpot(card.micro[i].name)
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
      {(badVisits || badProfile || badNotes || badLast || badPlans) && (
        <p className="save-error">本地存储不可用，刷新后可能丢失目标、计划和足迹。请先下载日报。</p>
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
          research={recording.purpose === 'research'}
          card={recording.card}
          close={close}
          record={() => open('record')}
        />
      )}
      {dialog === 'record' && recording && (
        <Checkin
          place={recording.place}
          point={recording.point.name}
          purpose={recording.purpose}
          save={record}
          close={close}
        />
      )}
    </div>
  )
}
export default App
