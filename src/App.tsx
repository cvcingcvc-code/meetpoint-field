import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Footprints, Map as MapIcon, MessageCircle, Settings2, X, Zap } from 'lucide-react'
import { CityMap } from './CityMap'
import { Conversation } from './Conversation'
import { mapAvailability } from './amapSession'
import { mapCheck } from './amapCheck'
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
import { ProductMatch } from './ProductMatch'
import { PlacePicker } from './PlacePicker'
import { Recommendations } from './Recommendations'
import { recommendPlaces } from './recommend'
import { makeStop, planKey, readPlan, type PlanStop } from './planning'
import { products, places, emptyApi, featuredPlace, lastDemoPlace, placeKeyword, mapSearchText } from './data'
import { buildStrategy, requestStrategy, interview, meetingGuide, meetingAt } from './strategy'
import { filterVisits, localDate, visitResult } from './visits'
import { downloadArchive } from './localData'
import { useLocal } from './useLocal'
import { useAmap } from './useAmap'
import { initialHypothesis, applyQuestion } from './validation'
import { workKind } from './business'
import { keepProfileLocal } from './privacy'
import type { ApiConfig, Hypothesis, MeetingGoal, NextCheck, Place, Product, Strategy, Visit } from './types'

type Dialog = 'api' | 'product' | 'compare' | 'match' | 'qianyu' | 'record' | 'practice' | 'simulate' | null

function App() {
  const [profile, setProfile, badProfile] = useLocal('field.products', {
    active: products[0].id,
    custom: [],
  })
  const [visits, save, badVisits] = useLocal('field.visits', [])
  const [notes, setNotes, badNotes] = useLocal('field.notes', {})
  const [last, setLast, badLast] = useLocal('field.demo', featuredPlace.id)
  const [plans, setPlans, badPlans] = useLocal('field.plans', {})
  const catalog = [...products, ...profile.custom]
  // 空 ID 只表示这次不带产品，不向产品库添加占位档案。
  const product = profile.active === '' ? undefined : catalog.find((p) => p.id === profile.active) || products[0]
  const productId = product?.id ?? ''
  const productName = product?.name ?? '不带产品'
  const [api, setApi] = useState(emptyApi)
  const testMap = location.hash === '#amap' && location.protocol !== 'file:'
  const [requested, setRequested] = useState(testMap ? placeKeyword(featuredPlace) : '')
  const [customTarget, setCustomTarget] = useState('')
  const [place, setPlace] = useState(() => lastDemoPlace(last))
  const [recent, setRecent] = useState<Place[]>([])
  const [district, setDistrict] = useState('')
  const [dialog, setDialog] = useState<Dialog>(testMap ? 'api' : null)
  const [recording, snapshot] = useState<ReturnType<typeof captureRecording>>()
  const [daily, setDaily] = useState(false)
  const [date, changeDate] = useState('')
  const [today, setToday] = useState(localDate)
  const [source, changeSource] = useState<Place['source']>('demo')
  const [notice, warn] = useState('')
  const [selectedSpot, selectSpot] = useState<string | null>('')
  const [panRequest, requestPan] = useState(0)
  const [other, setOther] = useState<Place>()
  const [generated, setGenerated] = useState<{ local: Strategy; result?: Strategy }>()
  const [mode, setMode] = useState<'pitch' | 'research'>('pitch')
  const [goal, setGoal] = useState<MeetingGoal | undefined>(product ? undefined : '了解行业')
  const purpose = goal ? 'conversation' : mode
  const close = () => setDialog(null)
  function open(next: Exclude<Dialog, null>) {
    cancelPending()
    setDialog(next)
  }
  const local = useMemo(() => buildStrategy(place, product), [place, product])
  const requestedModel = !!product && purpose === 'pitch' && !!api.apiKey && !!local.micro.length
  const privateProfile = requestedModel && keepProfileLocal(place, product)
  const modelOn = requestedModel && !privateProfile
  const ready = modelOn && generated?.local === local
  const base = (ready && generated.result) || local
  const areaCard = useMemo(
    () => (purpose === 'research' && product ? interview(place, product, local) : base),
    [purpose, base, product, place, local],
  )
  // 推广与调研可能以不同顺序展示同一组候选点。
  const index = candidateIndex(areaCard.micro, selectedSpot)
  const focus = areaCard.micro[index]
  const planSource = daily ? source : place.source
  const todayPlanKey = planKey(today, productId, planSource)
  const todayPlan = useMemo(() => readPlan(plans[todayPlanKey], planSource), [plans, todayPlanKey, planSource])
  // 计划中的问题需要主动启用，换产品、换来源、换日期及重新载入页面均不自动套用。
  const [activePlan, setActivePlan] = useState('')
  const applied = product && goal === '验证产品' && activePlan === todayPlanKey && planSource === place.source
    ? todayPlan.check : undefined
  const guide = useMemo(() => {
    if (!goal) return
    const proposed = meetingGuide(place, goal, product, local, focus)
    return applied ? applyQuestion(proposed, applied) : proposed
  }, [place, goal, product, local, focus, applied])
  const hypothesis: Hypothesis | undefined = applied
    ? { text: applied.hypothesis, origin: '走访计划' }
    : goal === '验证产品' || purpose === 'research'
      ? initialHypothesis(product, place, todayPlan.goal?.question) : undefined
  const card = useMemo(() => meetingAt(place, areaCard, focus), [place, areaCard, focus])
  const ai = privateProfile
    ? '档案含位置或敏感线索，已保留本地推断'
    : !modelOn
    ? '本地推断'
    : !ready
      ? '模型生成中'
      : generated.result
        ? '模型提词 · 本地评分'
        : '模型不可用，已用本地推断'
  const choices = useMemo(() => place.source === 'demo' ? places.filter((p) => p.city === place.city) : recent,
    [place.city, place.source, recent])
  const ranking = useMemo(() => recommendPlaces(place, choices, product, district), [place, choices, product, district])
  const noteKey = productId + '/' + place.id
  const archive = useMemo(
    () => filterVisits(visits, date || today, productId, source),
    [visits, date, today, productId, source],
  )
  const current = useMemo(
    () => filterVisits(visits, today, productId, place.source),
    [visits, today, productId, place.source],
  )
  const here = current.filter((v) => v.placeId === place.id && visitResult(v).purpose === purpose)
  function back() {
    cancelPending()
    setDaily(false)
    close()
    if (window.innerWidth <= 900) window.scrollTo(0, 0)
  }
  const showDaily = (afterSave = false) => {
    cancelPending()
    setDaily(true)
    changeSource(place.source)
    changeDate('')
    close()
    requestAnimationFrame(() => {
      const aside = document.querySelector('aside')
      if (window.innerWidth <= 900) aside?.scrollIntoView()
      if (!afterSave || aside?.querySelector('.save-error')) return
      // 在窄屏或有多组统计时，确保新保存的反馈不会被底部操作栏遮住。
      const review = aside?.querySelector('.visit-review')
      const footer = aside?.querySelector('.panel-foot')
      if (review && footer && review.getBoundingClientRect().bottom > footer.getBoundingClientRect().top)
        review.scrollIntoView({ block: 'start' })
    })
  }
  // 首查只更新地图，保留当前弹窗、编辑草稿和日报的来源筛选。
  function showPlace(next: Place, spotName: string | null = '') {
    if (next.source !== place.source) setActivePlan('')
    if (next.city !== place.city || next.source !== place.source || next.district !== district) setDistrict('')
    setPlace(next)
    selectSpot(spotName)
    setOther(undefined)
    if (next.source === 'amap')
      setRecent((prev) => [next, ...prev.filter((p) => p.id !== next.id)].slice(0, 6))
    else setLast(next.id)
  }
  function choose(next: Place, spotName: string | null = '') {
    requestPan((n) => n + 1)
    showPlace(next, spotName)
    changeSource(next.source)
    back()
  }
  function selectArea(next: string) {
    const filtered = recommendPlaces(place, choices, product, next)
    const target = filtered.best?.place ?? filtered.rows[0]?.place
    if (target && target.id !== place.id) choose(target)
    setDistrict(filtered.scope)
  }
  function inspectPlace(next: Place) {
    if (next.id !== place.id) choose(next)
    else cancelPending()
    requestAnimationFrame(() => document.querySelector('.scroll .intro')?.scrollIntoView({ block: 'start' }))
  }
  function pickSpot(name: string, fromMap = false) {
    if (!card.micro.some((spot) => spot.name === name)) return
    cancelPending()
    requestPan((n) => n + 1)
    selectSpot(name)
    if (fromMap) requestAnimationFrame(() => document.querySelector('.candidate.picked')?.scrollIntoView({ block: 'center' }))
  }
  const map = useAmap(api, place, selectedSpot ? focus : undefined, daily ? archive : null, panRequest, {
    onInitial: showPlace,
    onPlace: choose,
    onNotice: warn,
    onSpot: (name) => pickSpot(name, true),
  }, card.micro, customTarget, focus?.name)
  const { connecting, disabled } = mapAvailability(map.status, map.busy, place.source)
  const applyAt = product && !disabled && place.source === planSource ? (focus?.name ?? place.name) : undefined
  function carry(check: NextCheck, persist: boolean) {
    if (!product || today !== localDate()) {
      setToday(localDate())
      warn('日期或产品已变更，请重新核对下一问。')
      return
    }
    cancelPending()
    if (persist) setPlans((previous) => ({
      ...previous, [todayPlanKey]: { ...readPlan(previous[todayPlanKey], planSource), check },
    }))
    if (!applyAt) {
      warn('问题已放入当前来源的今日计划。切换到对应地图后再用于开口卡。')
      return
    }
    setActivePlan(todayPlanKey)
    switchGoal('验证产品')
    back()
    requestAnimationFrame(() => {
      const opener = document.querySelector<HTMLElement>('.opener')
      opener?.focus({ preventScroll: true })
      opener?.scrollIntoView({ block: 'start' })
    })
  }
  const trail = daily && source === place.source ? archive : null
  useEffect(() => {
    if (map.status === 'failed' && place.source === 'amap') {
      showPlace(lastDemoPlace(last))
      setRecent([])
    }
  }, [map.status, place.source, last])
  function cancelPending() {
    // 首次连接仍在读取选点时，演示页的操作不能中断初始化。
    if (place.source === 'amap') map.cancelQuery()
  }
  useEffect(() => {
    // 在已打开的单文件服务中输入 #amap 只会改变片段，不会重新挂载应用。
    // 仅展示配置入口，保护正在填写的表单和当前选点，不自动请求 SDK。
    if (location.protocol === 'file:') return
    const showSettings = () => {
      if (location.hash !== '#amap' || document.querySelector('dialog[open]')) return
      if (place.source === 'amap') map.cancelQuery()
      setRequested(placeKeyword(featuredPlace))
      setDialog('api')
    }
    window.addEventListener('hashchange', showSettings)
    return () => window.removeEventListener('hashchange', showSettings)
  }, [place.source, map.cancelQuery])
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
    // 仅查阅足迹时不请求模型。回到相同档案和选点，沿用本次已有的结果。
    if (daily || ready) return
    setGenerated(undefined)
    if (!product || !modelOn || (api.amapKey && place.source === 'demo' && map.status !== 'failed')) return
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
  }, [local, api, place, product, modelOn, map.status, daily, ready])

  function openApi(query = '') {
    setRequested(query)
    open('api')
  }
  function configure(next: ApiConfig, keyword = '') {
    warn('')
    if (next.apiKey !== api.apiKey || next.baseURL !== api.baseURL || next.model !== api.model)
      setGenerated(undefined)
    const changed = next.amapKey !== api.amapKey || next.securityJsCode !== api.securityJsCode
    if (changed || map.status === 'failed') {
      const input = mapSearchText(keyword)
      setCustomTarget(next.amapKey && input !== placeKeyword(lastDemoPlace(last)) ? input : '')
    }
    if (changed) {
      setRecent([])
      choose(lastDemoPlace(last))
    } else if (map.status === 'failed' && next.amapKey && next.securityJsCode) {
      map.retry()
    }
    setApi(next)
    close()
  }
  function selectProduct(next?: Product) {
    cancelPending()
    setActivePlan('')
    setProfile({
      ...profile,
      active: next?.id ?? '',
      custom: next?.id.startsWith('custom-')
        ? [next, ...profile.custom.filter((p) => p.id !== next.id)]
        : profile.custom,
    })
    if (!next) setGoal(goal ?? '了解行业')
    if (selectedSpot && candidateIndex(buildStrategy(place, next).micro, selectedSpot) < 0) {
      selectSpot(null)
      warn('候选点已变化，已保留选点中心。请选择会面地点。')
    }
    if (daily || !dialog) close()
    else back()
  }
  function switchPurpose(next: 'pitch' | 'research') {
    setActivePlan('')
    if (selectedSpot === '' && api.apiKey && focus) selectSpot(focus.name)
    setGoal(undefined)
    setMode(next)
    back()
  }
  function switchGoal(next: MeetingGoal) {
    cancelPending()
    if (next !== '验证产品') setActivePlan('')
    if (selectedSpot === '' && focus) selectSpot(focus.name)
    setGoal(next)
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
      if (selection.purpose) setActivePlan('')
      if (selection.purpose === 'conversation') setGoal(target.goal)
      else if (selection.purpose) {
        setMode(selection.purpose)
        setGoal(undefined)
      }
    }
    if (target.source === 'amap') {
      if (map.status !== 'ready') {
        warn('请先连接高德地图，再定位实地点位。')
        return
      }
      if (!target.center) {
        cancelPending()
        warn('无法还原选点中心，请重新选点。')
        return
      }
      map.locate(target.center, restore)
    } else if (map.status === 'ready') {
      cancelPending()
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
      recording.productId !== productId ||
      recording.purpose !== purpose ||
      recording.guide?.goal !== goal ||
      (entry.purpose === 'conversation' && entry.goal !== goal) ||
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
      productId,
      productName: product?.name ?? '',
      workKind: product ? workKind(product) : undefined,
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
      opening: recording.guide?.opening ?? recording.card.opening,
      ...entry,
    }
    save((prev) => [...prev, v])
    setActivePlan('')
    setToday(v.date)
    showDaily(true)
  }
  const mapStatus =
    map.status === 'loading'
      ? '连接中'
      : map.status === 'ready'
        ? map.basemap === 'complete' ? '高德地图' : '高德选点'
        : map.status === 'failed'
          ? '已回退演示'
          : '演示模式'
  const connectLabel = location.protocol === 'file:' ? '离线说明'
    : map.status === 'ready' ? '高德设置'
    : map.status === 'failed' ? '重连高德'
    : connecting ? '连接中' : '连接高德'
  function launch(key: 'record' | 'qianyu' | 'practice' | 'simulate' | 'match') {
    if (key === 'qianyu') setOther(choices.find((p) => p.id !== place.id))
    if (key === 'record' || key === 'practice' || key === 'simulate') {
      const next = captureRecording(place, productId, card, selectedSpot, purpose, guide, hypothesis)
      if (!next) {
        warn('原候选点已更新，请重新选择走访地点。')
        return
      }
      snapshot(next)
    }
    open(key)
  }
  const storageNotice = (badVisits || badProfile || badNotes || badLast || badPlans) && (
      <p className="save-error" role="alert">
        部分存档异常、已变更或不可写。本页改动可能仅临时保留。
        <button onClick={() => downloadArchive({
          'field.visits': visits, 'field.products': profile, 'field.notes': notes, 'field.demo': last, 'field.plans': plans,
        })}>下载本页可读记录</button>
      </p>
  )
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
          <span className="mission">选一站，问一件事，带回一个发现</span>
        </div>
        <nav>
          <button className={!daily ? 'on' : ''} onClick={back}>
            <MapIcon />
            选点地图
          </button>
          <button className={daily ? 'on' : ''} onClick={() => showDaily()}>
            <Footprints />
            今日足迹 <span>{current.length}</span>
          </button>
        </nav>
        <div className="connect">
          <span role="status" className={place.source === 'amap' ? 'live' : ''}>{mapStatus}</span>
          <button className="icon" title="连接服务" aria-haspopup="dialog" onClick={() => openApi()}>
            <Settings2 />{connectLabel}
          </button>
        </div>
      </header>
      {!daily && storageNotice}
      <main>
        <div className={'left' + (!daily && !connecting ? ' with-recommendations' : '')}>
          <div className="brief">
            <button className="switch" aria-label="切换产品" onClick={() => open('product')}>
              <span className="avatar" style={{ backgroundColor: product?.color ?? '#125647' }}>
                {product ? <Zap /> : <MessageCircle />}
              </span>
              <span>
                <small>产品可选</small>
                <b>{productName}</b>
              </span>
              <ChevronDown />
            </button>
            <div className="positioning">
              <b>{product?.tagline ?? '带着一个问题去见人'}</b>
              <small>{product?.audience ?? '听对方讲一次经历，带回一条新发现'}</small>
            </div>
            {product ? (
              <div className="seg">
                <button className={purpose === 'pitch' ? 'chosen' : ''} onClick={() => switchPurpose('pitch')}>
                  推广体验
                </button>
                <button className={purpose === 'research' ? 'chosen' : ''} onClick={() => switchPurpose('research')}>
                  市场调研
                </button>
              </div>
            ) : (
              <span className="visit-mode"><MessageCircle /> {goal}</span>
            )}
          </div>
          <CityMap
            {...map}
            trail={trail}
            trailDate={daily ? date || today : undefined}
            place={place}
            product={product}
            recommendedId={!daily && product && !ranking.tied && ranking.best?.facts.direct ? ranking.best.place.id : undefined}
            choose={choose}
            openApi={openApi}
            compare={() => open('compare')}
          />
          {!daily && !connecting && (
            <Recommendations ranking={ranking} place={place} product={product} spots={card.micro}
              index={index} selectArea={selectArea} selectPlace={inspectPlace}
              selectSpot={(name) => pickSpot(name, true)} />
          )}
        </div>
        <aside>
          {daily && storageNotice}
          {(!daily || !date || date === today) && (
            <DailyPlanner
              key={todayPlanKey}
              date={today}
              productName={productName}
              source={planSource}
              plan={todayPlan}
              applyAt={applyAt}
              onUseQuestion={(check) => carry(check, false)}
              visits={daily ? archive : current}
              candidate={!daily && focus ? makeStop(place, focus.name, card.peak, focus) : undefined}
              connecting={connecting}
              disabled={disabled}
              onOpen={() => {
                cancelPending()
                if (!daily && focus) selectSpot(focus.name)
              }}
              save={(plan) => {
                if (!plan.check) setActivePlan('')
                setPlans((prev) => ({ ...prev, [todayPlanKey]: plan }))
              }}
              locate={locateStop}
              back={back}
            />
          )}
          {daily ? (
            <Daily
              product={product}
              products={catalog}
              viewGroup={(next, origin) => {
                if ((next?.id ?? '') !== productId) selectProduct(next)
                else cancelPending()
                changeSource(origin)
              }}
              visits={archive}
              allVisits={visits}
              applyAt={applyAt}
              savedCheck={todayPlan.check}
              carry={(check) => carry(check, true)}
              switchProduct={() => open('product')}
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
              cancelPending={cancelPending}
              back={back}
            />
          ) : (
            <Plan
              key={place.id + '/' + productId}
              place={place}
              card={card}
              guide={guide}
              hypothesis={hypothesis}
              resetQuestion={() => setActivePlan('')}
              ranking={ranking}
              setGoal={switchGoal}
              product={product}
              changeProduct={() => product ? selectProduct() : open('product')}
              index={index}
              setIndex={(i) => pickSpot(card.micro[i].name)}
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
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button aria-label="关闭通知" onClick={() => warn('')}>
            <X />
          </button>
        </div>
      )}
      {!dialog && map.picker && <PlacePicker prompt={map.picker} />}
      {dialog === 'api' && (
        <ApiDialog
          api={api}
          failure={map.failure}
          check={mapCheck(map.status, map.basemap, place, map.failure)}
          initialKeyword={requested || (map.failure && customTarget) || placeKeyword(lastDemoPlace(last))}
          save={configure}
          close={close}
        />
      )}
      {dialog === 'product' && (
        <ProductDialog product={product} custom={profile.custom} save={selectProduct} close={close} />
      )}
      {dialog === 'match' && (
        <ProductMatch place={place} products={catalog} active={productId} choose={selectProduct} close={close} />
      )}
      {dialog === 'compare' && (
        <Compare
          place={place}
          product={product}
          ranking={ranking}
          choose={choose}
          close={close}
          verify={(p) => {
            setOther(p)
            open('qianyu')
          }}
        />
      )}
      {dialog === 'qianyu' && product && (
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
      {dialog === 'simulate' && recording && (
        <Conversation
          card={recording.card}
          guide={recording.guide}
          product={product}
          context={[recording.place.source === 'demo' ? '模拟点位' : '高德选点', recording.point.name,
            recording.guide?.goal ?? (recording.purpose === 'research' ? '市场调研' : '推广体验')].join(' · ')}
          close={close}
          practice={() => open('practice')}
        />
      )}
      {dialog === 'practice' && recording && (
        <Rehearsal
          guide={recording.guide}
          product={product}
          context={[productName, ...new Set([recording.place.name, recording.point.name])].join(' · ')}
          research={recording.purpose === 'research'}
          card={recording.card}
          close={close}
          simulate={() => open('simulate')}
          record={() => open('record')}
        />
      )}
      {dialog === 'record' && recording && (
        <Checkin
          guide={recording.guide}
          hypothesis={recording.hypothesis}
          productName={productName}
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
