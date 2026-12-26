import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawAmapOverlays } from '../src/amapOverlays.ts'
import { position } from '../src/amapSession.ts'
import { markerStatus } from '../src/visits.ts'

const selection = {
  center: [120.01, 30.28],
  radius: 500,
  focus: { point: [120.012, 30.281], name: '园区东楼' },
}
const route = [
  { point: selection.focus.point, status: 'strong' },
  { point: selection.center, status: 'none' },
]

function fixture() {
  const created = [], removed = [], notices = [], zoom = [], fit = []
  const doc = {
    createElement() {
      return {
        style: {}, children: [], append(child) { this.children.push(child) },
        setAttribute(k,v) { this[k] = v },
        addEventListener(k, fn) { this[k] = fn },
        removeEventListener(k, fn) { if (this[k] === fn) delete this[k] },
      }
    },
  }
  const overlay = (kind) => class {
    constructor(options) {
      this.kind = kind
      this.options = options
      created.push(this)
    }
    on(k, fn) { this[k] = fn }
    off(k, fn) { if (this[k] === fn) delete this[k] }
  }
  const sdk = { Marker: overlay('Marker'), Circle: overlay('Circle'), Polyline: overlay('Polyline') }
  const map = {
    remove(item) { removed.push(item) },
    setFitView(...args) { fit.push(args) },
    setZoomAndCenter(...args) { zoom.push(args) },
  }
  const draw = (view, reframe) => drawAmapOverlays({ map, sdk }, view, (msg) => notices.push(msg), doc, reframe)
  return { map, sdk, created, removed, notices, zoom, fit, draw }
}

test('仅更新标记或重建底图时不拉回视角，重复清理不会移除两次', () => {
  for (const view of [selection, [route[0]], route]) {
    const { draw, created, removed, fit, zoom, notices } = fixture()
    const clear = draw(view, false)
    assert.ok(created.length)
    assert.deepEqual([fit, zoom, notices], [[], [], []])
    clear()
    clear()
    assert.deepEqual(removed, created)
  }
})

test('同坐标按原顺序显示每次推广与调研的编号和颜色，连线仍经过全部微点', () => {
  const a = { lng: 120.012, lat: 30.281 }
  const visits = [
    { ...a, purpose: 'pitch', reach: 10, leads: 3 },
    { ...a, lng: 120.013, purpose: 'pitch', reach: 1, leads: 0 },
    { ...a, purpose: 'research', evidenceCount: 1 },
    { ...a, opening: '市场调研 · 上次呢？', reach: 1, leads: 1 },
  ]
  const { draw, created, fit, notices } = fixture()
  draw(visits.map((item) => ({ point: position(item), status: markerStatus(item) })))
  assert.deepEqual(created.map((item) => item.kind), ['Marker', 'Marker', 'Polyline'])
  const [first, second, line] = created.map((item) => item.options)
  assert.deepEqual(first.position, [120.012, 30.281])
  assert.deepEqual(second.position, [120.013, 30.281])
  const labels = (marker) => marker.content.children.map((el) => [el.textContent, el.style.backgroundColor])
  assert.deepEqual(labels(first), [['1', '#156554'], ['3', '#b86428'], ['4', '#556478']])
  assert.deepEqual(labels(second), [['2', '#556478']])
  assert.deepEqual(line.path, visits.map(position))
  assert.equal(line.showDir, true)
  assert.deepEqual(fit[0], [created, true, [110, 65, 90, 65], 16])
  assert.deepEqual(notices, [])
})

test('按视图检查必要组件，单点、空足迹与微点聚焦不依赖折线', () => {
  const { draw, sdk, created, zoom, notices } = fixture()
  delete sdk.Polyline
  draw([])
  assert.equal(created.length, 0)
  draw(selection)
  assert.deepEqual(created.map((item) => item.kind), ['Circle', 'Marker', 'Marker'])
  assert.deepEqual(created[0].options.center, selection.center)
  assert.equal(created[0].options.radius, 500)
  assert.equal(created[2].options.content.textContent, selection.focus.name)
  assert.deepEqual(zoom[0], [16, selection.focus.point, true])
  delete sdk.Circle
  draw([route[1]])
  assert.deepEqual(zoom[1], [16, selection.center, true])
  assert.deepEqual(notices, [])
})

test('整条路线仅在一处先推广再调研，标记分别可见且不依赖零长度折线', () => {
  const { draw, sdk, created, zoom, notices } = fixture()
  delete sdk.Polyline
  draw([route[0], { point: [...route[0].point], status: 'none' }])
  assert.equal(created.length, 1)
  const labels = created[0].options.content.children
  assert.deepEqual(labels.map((el) => el.textContent), ['1', '2'])
  assert.deepEqual(labels.map((el) => el.style.backgroundColor), ['#156554', '#556478'])
  assert.deepEqual(zoom[0], [16, route[0].point, true])
  assert.deepEqual(notices, [])
})

test('缺少必要构造器、视口或移除能力时提示，未创建难以回收的标记', () => {
  for (const missing of ['Marker', 'Circle', 'Polyline', 'setFitView', 'setZoomAndCenter', 'remove']) {
    const { draw, map, sdk, created, notices } = fixture()
    if (missing in map) delete map[missing]
    else delete sdk[missing]
    draw(missing === 'Polyline' || missing === 'setFitView' ? route : selection)
    assert.equal(created.length, 0)
    assert.match(notices[0], /已保留选点/)
  }
})

test('构造或调整视口抛错时回收已创建的覆盖物，之后仍可重绘', () => {
  for (const member of ['Circle', 'Marker', 'Polyline', 'setFitView', 'setZoomAndCenter']) {
    const { draw, sdk, map, created, removed, notices } = fixture()
    const owner = member in sdk ? sdk : map
    const original = owner[member]
    owner[member] = function () { throw new Error('模拟绘制失败') }
    const view = member === 'Polyline' || member === 'setFitView' ? route : selection
    draw(view)
    assert.deepEqual(removed, created)
    assert.match(notices[0], /已保留选点/)
    owner[member] = original
    const clear = draw(view)
    assert.ok(created.length > removed.length)
    clear()
    assert.deepEqual(removed, created)
    assert.equal(notices.length, 1)
  }
})

test('某个覆盖物移除异常不会阻断后续清理或重复移除', () => {
  const { map, draw, created, removed, notices } = fixture()
  const clear = draw(selection)
  map.remove = (item) => {
    removed.push(item)
    if (item === created[0]) throw new Error('模拟移除失败')
  }
  clear()
  clear()
  assert.deepEqual(removed, created)
  assert.equal(notices.length, 1)
  assert.match(notices[0], /未能清除/)
})

test('同楼保留独立按钮，其他标记双事件只选一次，重绘后旧回调不再响应', async () => {
  const { draw, created, removed, notices } = fixture()
  const selected = []
  const options = [
    { name: '示例甲', index: 1, point: selection.center },
    { name: '示例乙', index: 2, point: selection.focus.point },
    { name: '示例丙', index: 3, point: [...selection.center] },
  ]
  const clear = draw({ ...selection, options, selected: '示例丙', select: name => selected.push(name) })
  assert.deepEqual(notices, [])
  assert.deepEqual(created.map(c=>c.kind), ['Circle','Marker','Marker','Marker'])
  const [same, other] = created.slice(2)
  assert.equal(same.click, undefined)
  const [a,c] = same.options.content.children
  const [b] = other.options.content.children
  assert.deepEqual([a,c].map(button=>button.textContent),['1','3'])
  assert.deepEqual([a,c].map(button=>button['aria-pressed']),['false','true'])
  const tap = {stopPropagation(){}}
  const stale = a.click
  c.click(tap)
  a.click(tap)
  b.click(tap)
  other.click()
  assert.deepEqual(selected, ['示例丙','示例甲','示例乙'])
  await Promise.resolve()
  const sdkClick = other.click
  clear()
  stale(tap)
  sdkClick()
  assert.deepEqual(selected, ['示例丙','示例甲','示例乙'])
  assert.deepEqual(removed,created)
  assert.ok(!a.click && !c.click && !b.click && !other.click)
})

test('同一实地点位的多条模拟打卡显示总数和序号，不让标记随打卡次数无限增高',()=>{
  const {draw,created}=fixture()
  const same=Array.from({length:30},()=>route[0])
  draw(same)
  assert.equal(created.length,1)
  const content=created[0].options.content
  assert.equal(content.children.length,1)
  assert.equal(content.children[0].textContent,'30次')
  assert.match(content.title,/1、2、3.*29、30/)
})
