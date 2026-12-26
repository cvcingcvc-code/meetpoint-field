import type { Overlay, Position } from './amapLoader'
import type { MapSession } from './amapSession'
import type { markerStatus } from './visits'

type Stop = { point: Position; status: ReturnType<typeof markerStatus> }
type Selection = {
  center: Position
  radius: number
  focus?: { point: Position; name: string }
  options?: { point: Position; name: string; index: number }[]
  selected?: string
  select?: (name: string) => void
}
const colors = { strong: '#156554', positive: '#b86428', none: '#556478' }

export function drawAmapOverlays(
  { map, sdk }: Pick<MapSession, 'map' | 'sdk'>,
  view: Stop[] | Selection,
  notify: (message: string) => void,
  doc = document,
  reframe = true,
) {
  const overlays: Overlay[] = []
  let active = true
  const detach: (() => void)[] = []
  function clear() {
    active = false
    for (const remove of detach.splice(0)) remove()
    let failed = false
    for (const item of overlays.splice(0)) {
      try {
        map.remove(item)
      } catch {
        failed = true
      }
    }
    if (failed) notify('部分旧地图标记未能清除，请以当前选点和足迹列表为准。')
  }
  function badge(text: string, color: string) {
    const el = doc.createElement('span')
    el.style.cssText =
      'display:grid;place-items:center;padding:4px 8px;border-radius:18px;border:2px solid white;color:white;font:bold 13px sans-serif;box-shadow:0 2px 8px #102b2544;white-space:nowrap'
    el.style.backgroundColor = color
    el.textContent = text
    return el
  }
  function mark(position: Position, content: HTMLElement) {
    overlays.push(new sdk.Marker({ map, position, anchor: 'center', content }))
  }
  try {
    if (Array.isArray(view) && !view.length) return
    const line = Array.isArray(view) &&
      view.some(({ point }) => point[0] !== view[0].point[0] || point[1] !== view[0].point[1])
    const required = [sdk.Marker, map.remove, line ? map.setFitView : map.setZoomAndCenter]
    if (!Array.isArray(view)) required.push(sdk.Circle)
    if (line) required.push(sdk.Polyline)
    if (required.some((member) => typeof member !== 'function')) throw new Error('缺少地图标记组件')
    if (Array.isArray(view)) {
      // 仅合并同坐标的显示容器。密集打卡改显次数，序号和原始连线路径仍可核对。
      const groups = new Map<string, { point: Position; orders: number[] }>()
      view.forEach(({ point }, index) => {
        const key = point.join(',')
        let group = groups.get(key)
        if (!group) {
          group = { point, orders: [] }
          groups.set(key, group)
        }
        group.orders.push(index + 1)
      })
      for (const { point, orders } of groups.values()) {
        const content = doc.createElement('span')
        content.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:center;width:max-content;max-width:180px'
        content.title = '当日足迹 ' + orders.join('、')
        if (orders.length > 3) content.append(badge(orders.length + '次', colors.none))
        else for (const order of orders) content.append(badge(String(order), colors[view[order - 1].status]))
        mark(point, content)
      }
      if (line) {
        overlays.push(
          new sdk.Polyline({
            map,
            path: view.map((item) => item.point),
            strokeColor: '#156554',
            strokeWeight: 4,
            showDir: true,
          }),
        )
        if (reframe) map.setFitView(overlays, true, [110, 65, 90, 65], 16)
      } else if (reframe) map.setZoomAndCenter(16, view[0].point, true)
    } else {
      const { center, radius, focus } = view
      overlays.push(
        new sdk.Circle({
          map,
          center,
          radius,
          strokeColor: '#156554',
          strokeWeight: 2,
          strokeOpacity: 0.8,
          fillColor: '#156554',
          fillOpacity: 0.09,
        }),
      )
      mark(center, badge('选点', '#156554'))
      if (view.options?.length && view.select) {
        // 同一幢楼可能有多个 POI。只合并地图容器，保留每个编号、原坐标和独立点击。
        const groups = new Map<string, typeof view.options>()
        for (const option of view.options) {
          const key = option.point.join(',')
          groups.set(key, [...(groups.get(key) ?? []), option])
        }
        for (const group of groups.values()) {
          const point = group[0].point
          const content = doc.createElement('span')
          content.className = 'amap-spot-group'
          if (point[0] === center[0] && point[1] === center[1]) content.style.paddingBottom = '18px'
          const buttons = group.map(({ name, index }) => {
            const button = doc.createElement('button')
            button.type = 'button'
            button.className = 'amap-spot'
            button.textContent = String(index)
            button.setAttribute('aria-label', '地图会面点 ' + index + ' ' + name)
            button.setAttribute('aria-pressed', String(name === view.selected))
            button.title = name
            content.append(button)
            return button
          })
          const marker = new sdk.Marker({ map, position: point, anchor: 'bottom-center', bubble: false,
            zIndex: group.some(item => item.name === view.selected) ? 160 : 130, content }) as {
              on?: (event: string, fn: () => void) => void
              off?: (event: string, fn: () => void) => void
            }
          overlays.push(marker)
          buttons.forEach((button, i) => {
            // 多点容器必须由具体按钮选中，不能让 SDK 的整组 click 代选第一家。
            let selecting = false
            const choose = () => {
              if (!active || selecting) return
              selecting = true
              queueMicrotask(() => { selecting = false })
              view.select?.(group[i].name)
            }
            const click = (event: MouseEvent) => {
              event.stopPropagation()
              choose()
            }
            button.addEventListener('click', click)
            if (buttons.length === 1) marker.on?.('click', choose)
            detach.push(() => {
              button.removeEventListener('click', click)
              if (buttons.length === 1) {
                try { marker.off?.('click', choose) } catch { /* 销毁后旧回调也受 active 限制 */ }
              }
            })
          })
        }
      } else if (focus) mark(focus.point, badge(focus.name, '#b45223'))
      if (reframe) map.setZoomAndCenter(focus ? 16 : radius === 500 ? 15 : 14, focus?.point ?? center, true)
    }
    return clear
  } catch {
    clear()
    notify('地图标记显示失败，已保留选点和足迹。请稍后重试。')
  }
}
