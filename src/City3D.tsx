import { useEffect, useRef } from 'react'
import { Crosshair, Minus, Plus } from 'lucide-react'
import * as THREE from 'three'
import { explainPlace } from './strategy'
import { demoTrail, groupTrail } from './demoTrail'
import type { Place, Product, Visit } from './types'
import './city3d.css'

type Props = {
  markers: Place[]
  place: Place
  product?: Product
  recommendedId?: string
  choose: (p: Place) => void
  trail: Visit[] | null
  onFallback: () => void
}
type Part = {
  matrix: THREE.Matrix4
  color: string
  landmark: number
}
type Coordinate = { x: number; y: number }
type Controls = { home: () => void; zoom: (factor: number) => void; update: () => void }

// Illustrative districts in model space. These coordinates never enter AMap.
const sites = [
  { x: -2, z: -4, h: 3.5 },
  { x: 6, z: -4, h: 2.1 },
  { x: 2, z: 4, h: 1.8 },
  { x: -6, z: 4, h: 2.5 },
]
const clamp = THREE.MathUtils.clamp
const teal = '#116151'
const accent = '#ef6539'

function makeCity(scene: THREE.Scene, markers: Place[]) {
  const boxes: Part[] = [],
    trees: Part[] = [],
    cylinders: Part[] = []
  let seed = 24
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pick = (list: string[]) => list[Math.floor(random() * list.length)]
  const add =
    (parts: Part[]) =>
    (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: string,
      landmark = -1,
      rotation = 0,
    ) => {
      const matrix = new THREE.Matrix4().makeRotationY(rotation)
      matrix.scale(new THREE.Vector3(w, h, d)).setPosition(x, y + h / 2, z)
      parts.push({ matrix, color, landmark })
    }
  const box = add(boxes),
    foliage = add(trees),
    round = add(cylinders)
  function tree(x: number, z: number, radius = 0.13 + random() * 0.13) {
    box(x, 0.06, z, 0.048, radius * 1.4, 0.048, '#99765a')
    foliage(
      x,
      0.06 + radius * 0.85,
      z,
      radius,
      radius * 2.4,
      radius,
      pick(['#79ab72', '#89b67c', '#b2cf80', '#559b76']),
    )
  }
  function avenue(x: number, z: number) {
    for (let i = -1.4; i <= 1.4; i += 0.56) {
      tree(x + i, z + 1.53, 0.14 + random() * 0.05)
      tree(x + 1.54, z + i, 0.14 + random() * 0.05)
    }
  }
  function block(x: number, z: number) {
    box(x, 0.01, z, 3.39, 0.07, 3.39, '#f9f8ef')
    if (random() < 0.17) {
      box(x, 0.081, z, 3.1, 0.02, 3.1, '#b5d49b')
      box(x, 0.11, z, 0.24, 0.01, 3.12, '#f4e5bb')
      box(x, 0.11, z, 3.12, 0.01, 0.22, '#f4e5bb')
      for (let i = 0; i < 19; i++) {
        tree(
          x + (i % 2 ? 1 : -1) * (0.3 + random()),
          z + (i % 3 ? 1 : -1) * (0.3 + random()),
          0.19 + random() * 0.18,
        )
      }
      return
    }
    const high = random() < 0.24
    const floors = high ? 2.4 : 1.1
    for (const dx of [-0.74, 0.74]) {
      for (const dz of [-0.74, 0.74]) {
        const px = x + dx,
          pz = z + dz
        const w = 0.78 + random() * 0.48,
          d = 0.7 + random() * 0.53
        const h = 0.35 + random() * floors
        box(px, 0.08, pz, w, h, d, pick(['#f3f3ee', '#eaece6', '#e5eaea', '#dce5e6', '#f0ede4']))
        box(px, 0.08 + h, pz, w + 0.025, 0.055, d + 0.025, '#fdfbf6')
        if (h > 1.1) {
          box(px - 0.05, h + 0.14, pz, w * 0.5, 0.1, d * 0.42, '#d1dcdc')
          for (let k = 0.38; k < h; k += 0.35) {
            box(px, k, pz, w + 0.01, 0.095, d + 0.01, '#c3d6da')
          }
        } else if (random() < 0.6) {
          box(px, h + 0.14, pz, w * 0.83, 0.013, d * 0.83, '#dfe5e1')
        }
      }
    }
    avenue(x, z)
  }

  // Stepped offices, a campus courtyard, a waterfront pavilion and terraced housing.
  function landmark(i: number) {
    const { x, z } = sites[i]
    box(x, 0.01, z, 3.39, 0.07, 3.39, '#fffaf1')
    box(x, 0.08, z, 3.18, 0.02, 3.18, '#cce0aa')
    for (const sign of [-1, 1]) {
      box(x, 0.102, z + sign * 1.21, 3, 0.018, 0.2, '#fffae6')
      box(x + sign * 1.22, 0.102, z, 0.2, 0.018, 3, '#fffae6')
    }
    const tower = (dx: number, dz: number, w: number, d: number, h: number) => {
      box(x + dx, 0.1, z + dz, w, h, d, teal, i)
      for (let y = 0.34; y < h; y += 0.32) {
        box(x + dx, y, z + dz, w + 0.038, 0.046, d + 0.038, '#d6eeea', i)
      }
      box(x + dx, h + 0.1, z + dz, w + 0.05, 0.07, d + 0.05, '#fffff0', i)
      box(x + dx, h + 0.17, z + dz, w * 0.87, 0.016, d * 0.87, teal, i)
    }
    if (i === 0) {
      tower(-0.46, -0.28, 1.08, 1.15, 3.15)
      tower(0.59, 0.28, 0.84, 1.22, 2.28)
      box(x - 0.47, 3.34, z - 0.3, 0.53, 0.24, 0.62, teal, i)
      box(x + 0.08, 0.11, z + 0.84, 1.9, 0.46, 0.6, teal, i)
      for (let slot = 0; slot < 4; slot++) {
        box(x - 0.4 + slot * 0.33, 0.12, z + 1.15, 0.17, 0.32, 0.026, '#d3e5de', i)
      }
    } else if (i === 1) {
      tower(0, -0.65, 2.25, 0.67, 0.94)
      for (const side of [-1, 1]) tower(0.87 * side, 0.25, 0.54, 1.3, 0.68)
      tower(0, -0.54, 0.52, 0.66, 1.96)
      box(x, 0.13, z + 0.7, 0.68, 0.012, 1.58, '#f7f3dc')
    } else if (i === 2) {
      tower(0.53, -0.24, 1.18, 1.48, 1.12)
      round(x - 0.32, 0.1, z + 0.06, 1.74, 1.45, 1.74, teal, i)
      for (const y of [0.38, 0.76, 1.14, 1.52]) round(x - 0.32, y, z + 0.06, 1.84, 0.071, 1.84, '#f4f7df', i)
      round(x - 0.32, 1.59, z + 0.06, 1.6, 0.08, 1.6, teal, i)
      round(x - 0.32, 1.67, z + 0.06, 0.95, 0.12, 0.95, '#c9e8da', i)
    } else {
      tower(-0.46, -0.55, 1.28, 0.69, 2.21)
      tower(0.62, -0.21, 0.75, 1.36, 1.73)
      tower(-0.5, 0.64, 1.07, 0.68, 1.12)
    }
    avenue(x, z)
    for (const dx of [-1.5, 1.5]) {
      for (const dz of [-1.3, -0.79, -0.28, 0.32, 0.97]) tree(x + dx, z + dz)
    }
  }

  box(0, -0.1, 0, 60, 0.1, 60, '#c9d2d4')
  const activeSites = markers.map((_, i) => (markers.length === 2 ? i * 2 : i))
  for (let x = -14; x <= 14; x += 4) {
    for (let z = -16; z <= 16; z += 4) {
      if (!z) continue
      const i = sites.findIndex((site) => site.x === x && site.z === z)
      if (activeSites.includes(i)) landmark(i)
      else block(x, z)
      for (let k = 0; k < 6; k++) {
        box(x + k * 0.56 - 1.45, 0.008, z + 2, 0.29, 0.008, 0.03, '#ffffff')
        box(x + 2, 0.008, z + k * 0.56 - 1.45, 0.03, 0.008, 0.29, '#ffffff')
      }
      for (let k = 0; k < 5; k++) {
        box(x + 1.52, 0.012, z + 1.77 + k * 0.115, 0.24, 0.012, 0.056, '#ffffff')
        box(x + 1.77 + k * 0.115, 0.012, z + 1.52, 0.056, 0.012, 0.24, '#ffffff')
      }
      if (random() < 0.56) {
        const px = x + random() * 2 - 1,
          pz = z + 2.14
        box(px, 0.02, pz, 0.33, 0.08, 0.15, pick(['#ffffff', '#e9b875', '#658692', '#f78157']))
        box(px, 0.1, pz, 0.19, 0.056, 0.14, '#fbfaf3')
      }
    }
  }

  // Gently bending river, grassy embankments, paved promenades and bridges.
  const bend = (x: number) => 0.35 * Math.sin(x * 0.58)
  function strip(halfWidth: number, height: number, color: string) {
    const vertices: number[] = [],
      faces: number[] = []
    for (let i = 0; i <= 160; i++) {
      const x = i / 4 - 20
      vertices.push(x, height, bend(x) - halfWidth, x, height, bend(x) + halfWidth)
      if (i) faces.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geometry.setIndex(faces)
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }))
    mesh.receiveShadow = true
    scene.add(mesh)
  }
  strip(1.68, 0.022, '#a1c78c')
  strip(1.32, 0.033, '#fff6de')
  strip(1.14, 0.044, '#9fdcef')
  strip(1.02, 0.056, '#72bfdc')
  for (let i = 0; i < 170; i++) {
    const x = random() * 30 - 15
    if (Math.abs(x % 4) > 0.52 && Math.abs(x % 4) < 3.48) tree(x, bend(x) + (i % 2 ? -1.5 : 1.5))
    box(x, 0.063, bend(x) + (random() - 0.5) * 1.78, 0.12 + random() * 0.33, 0.006, 0.021, '#b3e4ec')
  }
  for (let x = -12; x <= 12; x += 4) {
    const w = x % 8 ? 0.42 : 0.93
    box(x, 0.075, 0, w, 0.09, 4.08, '#fff8dd')
    box(x, 0.166, 0, w - 0.12, 0.014, 4.08, x % 8 ? '#deb987' : '#adbfc5')
    for (const side of [-1, 1]) {
      box(x + (side * w) / 2, 0.18, 0, 0.038, 0.11, 3.91, '#fffdf8')
      box(x, 0.06, side * 0.84, w, 0.08, 0.25, '#d2d4c8')
    }
  }
  for (const x of [-2.2, 5.53]) {
    box(x, 0.08, bend(x), 0.82, 0.1, 0.3, '#fbfcf6')
    box(x + 0.09, 0.18, bend(x), 0.48, 0.11, 0.23, '#406f89')
    box(x + 0.09, 0.29, bend(x), 0.54, 0.04, 0.28, '#f8f8f1')
  }

  // Batch the whole city in three draw calls. Landmark IDs also drive ray picking.
  const material = new THREE.MeshLambertMaterial()
  // 只在建城时排序。拖动期间只绘制批次前段，保留地标的完整几何和拾取 ID。
  function levels(parts: Part[], keep: (part: Part, index: number) => boolean) {
    const main: Part[] = []
    const details: Part[] = []
    parts.forEach((part, index) => (keep(part, index) ? main : details).push(part))
    return { parts: main.concat(details), movingCount: main.length }
  }
  const buildings = levels(boxes, ({ matrix, landmark }) => {
    // 保留地块、桥面和楼体，静止后再画窗框、路面标线和细小的树干。
    const { 0: w, 5: h, 10: d } = matrix.elements
    return landmark >= 0 || w >= 2 || d >= 2 || (h >= 0.25 && w >= 0.5)
  })
  const batches = [
    [buildings, new THREE.BoxGeometry()],
    [levels(trees, (_, i) => i % 4 === 0), new THREE.IcosahedronGeometry(1, 0)],
    [{ parts: cylinders, movingCount: cylinders.length }, new THREE.CylinderGeometry(0.5, 0.5, 1, 36)],
  ] as const
  const models = batches.map(([{ parts, movingCount }, geometry]) => {
    const mesh = new THREE.InstancedMesh(geometry, material, parts.length)
    parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new THREE.Color(color))
    })
    mesh.castShadow = mesh.receiveShadow = true
    scene.add(mesh)
    return { mesh, parts, movingCount }
  })
  const range = new THREE.Mesh(
    new THREE.RingGeometry(2.15, 2.22, 96),
    new THREE.MeshBasicMaterial({ color: accent, depthTest: false, transparent: true, opacity: 0.84 }),
  )
  range.rotation.x = -Math.PI / 2
  range.renderOrder = 2
  scene.add(range)
  function select(id: string) {
    const active = activeSites[markers.findIndex((p) => p.id === id)]
    range.visible = active != null
    if (range.visible) range.position.set(sites[active].x, 0.15, sites[active].z)
    for (const { mesh, parts } of models) {
      parts.forEach(({ landmark, color }, i) => {
        if (landmark >= 0 && color === teal)
          mesh.setColorAt(i, new THREE.Color(active === landmark ? accent : teal))
      })
      mesh.instanceColor!.needsUpdate = true
    }
  }
  function hit(ray: THREE.Raycaster) {
    const result = ray.intersectObjects(
      models.map((model) => model.mesh),
      false,
    )[0]
    if (!result || result.instanceId == null) return
    const model = models.find((item) => item.mesh === result.object)
    const landmark = model?.parts[result.instanceId].landmark
    return landmark == null ? undefined : markers[activeSites.indexOf(landmark)]
  }
  function detail(moving: boolean) {
    for (const { mesh, parts, movingCount } of models) {
      mesh.count = moving ? movingCount : parts.length
      mesh.receiveShadow = !moving
    }
  }
  return { select, hit, detail, anchors: activeSites.map((i) => sites[i]) }
}

function positionLabels(host: HTMLElement, points: Coordinate[], width: number, height: number) {
  const buttons = [...host.querySelectorAll<HTMLButtonElement>('.pin3d')]
  const occupied: { x: number; y: number; w: number; h: number }[] = [
    { x: width - 27, y: height * 0.5, w: 54, h: 122 },
  ]
  const sizes = buttons.map((b) => ({ w: b.offsetWidth, h: b.offsetHeight }))
  const leaders = host.querySelectorAll<SVGLineElement>('.city3d-stem')
  points.forEach((point, i) => {
    const { w, h } = sizes[i]
    const x = clamp(point.x, 7 + w / 2, width - w / 2 - 7)
    const y = clamp(point.y - h / 2 - 14, 70 + h / 2, height - 55 - h / 2)
    const choices = [0, -1, 1, -2, 2, -3, 3].flatMap((offset) =>
      // 窄屏优先紧贴缩放控件左侧或相邻标签，避免整行移到另一栋楼上。
      [x, x - w * .6, x + w * .6, ...occupied.flatMap(item => [
        item.x - (item.w + w) / 2 - 4, item.x + (item.w + w) / 2 + 4,
      ])].map((candidate) => ({
        x: clamp(candidate, 7 + w / 2, width - w / 2 - 7),
        y: clamp(y + offset * (h + 7), 70 + h / 2, height - 55 - h / 2),
      })),
    )
    choices.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
    const position = choices.find((p) =>
      occupied.every(
        (item) =>
          Math.abs(item.x - p.x) >= (w + item.w) / 2 + 4 || Math.abs(item.y - p.y) >= (h + item.h) / 2 + 4,
      ),
    ) ?? { x, y }
    occupied.push({ ...position, w, h })
    buttons[i].style.transform =
      `translate3d(${Math.round(position.x - w / 2)}px,${Math.round(position.y - h / 2)}px,0)`
    const line = leaders[i]
    line.setAttribute('x1', String(position.x))
    line.setAttribute('y1', String(position.y))
    line.setAttribute('x2', String(point.x))
    line.setAttribute('y2', String(point.y))
  })
}

export function City3D(props: Props) {
  const { markers, place, product, trail, choose } = props
  const groups = groupTrail(demoTrail(trail, place.city))
  const root = useRef<HTMLDivElement>(null)
  const actions = useRef<Controls | null>(null)
  const current = useRef(props)
  const district = markers.map((p) => p.id).join(',')
  useEffect(() => {
    current.current = props
  })
  useEffect(() => {
    const host = root.current!
    const canvas = host.querySelector('canvas')!
    const fallback = () => current.current.onFallback()
    let renderer: THREE.WebGLRenderer
    try {
      const context = canvas.getContext('webgl2', { antialias: true })
      if (!context) return fallback()
      renderer = new THREE.WebGLRenderer({ canvas, context })
    } catch {
      return fallback()
    }
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 140)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#eaf1ec')
    scene.add(new THREE.HemisphereLight('#fffef9', '#d0e3ee', 2.03))
    const sun = new THREE.DirectionalLight('#fff9eb', 1.81)
    sun.position.set(-10, 18, 6)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -16, right: 16, bottom: -16, top: 16, near: 0.1, far: 55 })
    sun.shadow.normalBias = 0.018
    sun.shadow.bias = -0.0003
    scene.add(sun)
    const city = makeCity(scene, markers)
    let yaw = -0.39,
      tilt = 0.8,
      zoom = 1,
      frame = 0
    let selected = ''
    let settling = 0
    let moving = false
    const route = host.querySelectorAll('polyline')
    const ray = new THREE.Raycaster()
    function draw() {
      frame = 0
      const { clientWidth: width, clientHeight: height } = host
      if (!width || !height) return
      // 拖动期间降低底图采样，文字和点击坐标始终使用 CSS 像素。
      const ratio = moving ? Math.min(pixelRatio * 0.7, Math.sqrt(200000 / (width * height))) : pixelRatio
      if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio))
        renderer.setDrawingBufferSize(width, height, ratio)
      if (selected !== current.current.place.id) {
        selected = current.current.place.id
        city.select(selected)
      }
      const scale = Math.max(1, Math.min(width / 16.4, (height - 110) / 12)) * zoom
      camera.left = -width / (2 * scale)
      camera.right = -camera.left
      camera.top = height / (2 * scale)
      camera.bottom = -camera.top
      camera.updateProjectionMatrix()
      const target = 1.8 + clamp((500 - height) / 145, 0, 1.25)
      camera.position.set(
        45 * Math.cos(tilt) * Math.sin(yaw),
        target + 45 * Math.sin(tilt),
        45 * Math.cos(tilt) * Math.cos(yaw),
      )
      camera.lookAt(0, target, 0)
      city.detail(moving)
      renderer.render(scene, camera)
      const points = city.anchors.map(({ x, z, h }) => {
        const pos = new THREE.Vector3(x, h, z).project(camera)
        return { x: ((pos.x + 1) * width) / 2, y: ((1 - pos.y) * height) / 2 }
      })
      positionLabels(host, points, width, height)
      const path =
        current.current.trail
          ?.map((v) => points[markers.findIndex((p) => p.id === v.placeId)])
          .filter(Boolean)
          .map((p) => [p.x, p.y].join(','))
          .join(' ') || ''
      route.forEach((line) => line.setAttribute('points', path))
    }
    function update() {
      if (!frame) frame = requestAnimationFrame(draw)
    }
    function motion() {
      moving = true
      window.clearTimeout(settling)
      if (!pointers.size) settle()
      update()
    }
    function settle() {
      window.clearTimeout(settling)
      settling = window.setTimeout(() => {
        moving = false
        update()
      }, 400)
    }
    const observer = new ResizeObserver(update)
    observer.observe(host)
    const pointers = new Map<number, Coordinate>()
    let start: Coordinate | null = null,
      pinch = 0
    function changeZoom(factor: number) {
      const next = clamp(zoom * factor, 0.78, 1.7)
      if (zoom === next) return
      zoom = next
      motion()
    }
    function separation() {
      const [a, b] = [...pointers.values()]
      return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
    }
    function down(e: PointerEvent) {
      if (e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      const pos = { x: e.clientX, y: e.clientY }
      pointers.set(e.pointerId, pos)
      start = pointers.size === 1 ? pos : null
      if (pointers.size > 1) pinch = separation()
    }
    function move(e: PointerEvent) {
      const last = pointers.get(e.pointerId)
      if (!last) return
      const pos = { x: e.clientX, y: e.clientY }
      pointers.set(e.pointerId, pos)
      if (pointers.size > 1) {
        const next = separation()
        changeZoom(next / pinch)
        pinch = next
      } else {
        if (start && Math.hypot(start.x - pos.x, start.y - pos.y) < 4) return
        start = null
        yaw -= (pos.x - last.x) * 0.008
        tilt = clamp(tilt + (pos.y - last.y) * 0.005, 0.49, 1.26)
        motion()
      }
    }
    function up(e: PointerEvent) {
      pointers.delete(e.pointerId)
      if (!pointers.size && moving) settle()
      if (start && e.type === 'pointerup') {
        const bounds = canvas.getBoundingClientRect()
        ray.setFromCamera(
          new THREE.Vector2(
            ((e.clientX - bounds.left) / bounds.width) * 2 - 1,
            1 - ((e.clientY - bounds.top) / bounds.height) * 2,
          ),
          camera,
        )
        const picked = city.hit(ray)
        if (picked) current.current.choose(picked)
      }
      start = null
    }
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      changeZoom(Math.exp(-e.deltaY * 0.0013))
    }
    const events = new AbortController()
    const opts = { signal: events.signal }
    canvas.addEventListener('pointerdown', down, opts)
    canvas.addEventListener('pointermove', move, opts)
    canvas.addEventListener('pointerup', up, opts)
    canvas.addEventListener('pointercancel', up, opts)
    canvas.addEventListener('wheel', wheel, { ...opts, passive: false })
    canvas.addEventListener('webglcontextlost', fallback, opts)
    actions.current = {
      update,
      zoom: changeZoom,
      home() {
        yaw = -0.39
        tilt = 0.8
        zoom = 1
        update()
      },
    }
    update()
    return () => {
      events.abort()
      observer.disconnect()
      window.clearTimeout(settling)
      cancelAnimationFrame(frame)
      actions.current = null
      scene.traverse((item) => {
        if (item instanceof THREE.InstancedMesh) item.dispose()
        if (item instanceof THREE.Mesh) {
          item.geometry.dispose()
          item.material.dispose()
        }
      })
      sun.shadow.dispose()
      renderer.dispose()
      if (!canvas.isConnected) renderer.forceContextLoss()
    }
  }, [district])
  useEffect(() => {
    actions.current?.update()
  }, [place.id, product, trail])
  return (
    <div className="city3d" ref={root}>
      <canvas key={district} aria-label="三维城市示意图，可拖动旋转，滚轮或双指缩放" />
      <svg className="city3d-overlay" aria-hidden="true">
        <polyline stroke="#fff" strokeWidth="5" />
        <polyline stroke={accent} strokeWidth="3" strokeDasharray="7 4" />
        {markers.map((p) => (
          <line
            className="city3d-stem"
            key={p.id}
            stroke={place.id === p.id ? accent : teal}
            strokeWidth="2"
          />
        ))}
      </svg>
      {markers.map((p) => {
        const priority = product && explainPlace(p, product)
        const stops = groups.find(group => group.entries[0].visit.placeId === p.id)
        return (
          <button
            key={p.id}
            type="button"
            className="pin3d"
            data-recommended={p.id === props.recommendedId || undefined}
            aria-pressed={p.id === place.id}
            onClick={() => choose(p)}
          >
            {stops && <span title={stops.title}>{stops.label}</span>}
            {p.name}
            {priority?.eligible && <b aria-label={'试访优先级 ' + priority.score + ' 分'}>{priority.score}</b>}
          </button>
        )
      })}
      <div className="city3d-controls">
        <button title="放大" aria-label="放大" onClick={() => actions.current?.zoom(1.18)}>
          <Plus size={17} />
        </button>
        <button title="缩小" aria-label="缩小" onClick={() => actions.current?.zoom(1 / 1.18)}>
          <Minus size={17} />
        </button>
        <button title="复位视角" aria-label="复位视角" onClick={() => actions.current?.home()}>
          <Crosshair size={17} />
        </button>
      </div>
    </div>
  )
}
