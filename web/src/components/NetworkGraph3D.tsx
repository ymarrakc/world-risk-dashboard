// Networks, 3D view (lazy-loaded; uses the same three.js as the globe). Same networks, same encoding as the 2D graph:
// color = overall risk, size = weighted degree, cubes = blocs and organizations, spheres = countries, edge width = flow.
// Height = overall risk (optional); the force layout spreads nodes on the horizontal plane. Informational only.
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force'
import { reducedMotion } from '../motion'
import DimSwitch from './DimSwitch'
import { FLOOR_Y, H3D, HEIGHT_TICKS, heightOf, type Dim } from '../net3d'
import { communityColor, edgeColor, edgeTooltip, edgeWidth, placeLabels, seededRandom, showArrows, strength, type NetDoc, type NetEdge, type StrengthMode } from '../network'

interface Props {
  doc: NetDoc
  edges: NetEdge[]
  mode: StrengthMode
  nodeColor: (id: string) => string
  nodeRadius: (id: string) => number
  /** overall risk score (0–100) or null for unranked; drives the height */
  riskOf: (id: string) => number | null
  labels: Set<string>
  outline: boolean
  highlight: string | null
  nameOf: (id: string) => string
  shortOf: (id: string) => string
  nodeTooltip: (id: string) => string[]
  onNodeClick: (id: string) => void
  onBackgroundClick: () => void
  onBack: () => void
  frame?: { left: number; right: number; top: number; bottom: number }
  ghost?: { nodes: Set<string>; edge: (s: string, t: string) => boolean } | null
  dim: Dim
  setDim: (d: Dim) => void
  heightOn: boolean
  setHeightOn: (v: boolean) => void
}

interface N3 extends SimulationNodeDatum { id: string; r: number; hub: boolean; z3: number; vz: number; mesh?: THREE.Mesh; halo?: THREE.Mesh; label?: CSS2DObject }
interface L3 extends SimulationLinkDatum<N3> { e: NetEdge; w: number; line?: Line2; arrow?: THREE.Mesh; ghost: boolean }

const BG = 0x0b0f17
const SPREAD = 1.3 // horizontal scene units per 2D-layout unit (kept moderate so the risk height reads clearly)
const SCALE = 1.25 // node radius: scene units per 2D pixel radius
const VIEWS = {
  reset: { pos: [0, H3D * 1.15, 1050], target: [0, H3D * 0.45, 0] },
  top: { pos: [0, 1500, 1], target: [0, 0, 0] },
  side: { pos: [1250, H3D * 0.5, 0], target: [0, H3D * 0.5, 0] },
} as const

/** Camera distance at which the whole layout (horizontal radius r, the risk axis with its labels) fits the canvas, for the
 *  current aspect ratio. `reserve` is the share of the canvas height covered by the toolbar at the top: the fit keeps the
 *  axis labels out of it (the same share is kept free at the bottom, so the view stays centred). */
export function fitDistance(camera: { fov: number; aspect: number }, r: number, withHeight: boolean, reserve = 0): number {
  const vf = (camera.fov * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect)
  const free = Math.max(0.4, 1 - 2 * Math.min(0.3, Math.max(0, reserve)))
  const byWidth = r / Math.tan(Math.min(vf, hf) / 2)
  // the axis title sits at 1.3 × H3D, ~0.85 × H3D above the camera target; 1.0 leaves room for the label text
  const byHeight = withHeight ? (H3D * 1.0) / (Math.tan(vf / 2) * free) : 0
  return Math.max(byWidth, byHeight) * 1.08
}

export default function NetworkGraph3D(p: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const three = useRef<{ renderer: THREE.WebGLRenderer; labels: CSS2DRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls
    graphGroup: THREE.Group; axisGroup: THREE.Group; dirty: boolean; fly: null | { from: THREE.Vector3; to: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; start: number; ms: number } } | null>(null)
  const [tip, setTip] = useState<{ x: number; y: number; lines: string[] } | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [rotate, setRotate] = useState(false)
  const [resetKey, setResetKey] = useState(0)
  const graphRef = useRef<{ nodes: N3[]; links: L3[] }>({ nodes: [], links: [] })
  /** horizontal radius of the current layout (scene units) */
  /** share of the canvas height covered by the toolbar (measured: it wraps to two rows on narrower screens) */
  const topReserve = () => {
    const el = wrap.current, tb = el?.querySelector('.net-toolbar')
    if (!el || !tb || window.innerWidth <= 800) return 0
    const a = el.getBoundingClientRect(), b = tb.getBoundingClientRect()
    return a.height > 0 ? Math.max(0, b.bottom - a.top + 8) / a.height : 0
  }
  const layoutRadius = () => Math.max(260, ...graphRef.current.nodes.map((n) => (n.mesh ? Math.hypot(n.mesh.position.x, n.mesh.position.z) : 0))) + 60
  const propsRef = useRef(p); propsRef.current = p
  const hoveredRef = useRef(hovered); hoveredRef.current = hovered

  // ---------- scene (once) ----------
  useEffect(() => {
    const el = wrap.current!
    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    renderer.setClearColor(BG)
    el.appendChild(renderer.domElement)
    renderer.domElement.className = 'net3d-canvas'
    const labels = new CSS2DRenderer()
    labels.domElement.className = 'net3d-labels'
    el.appendChild(labels.domElement)
    const scene = new THREE.Scene()
    scene.fog = new THREE.Fog(BG, 900, 2600) // depth fade: far nodes are subtler
    scene.add(new THREE.AmbientLight(0xffffff, 0.75))
    const sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.set(400, 900, 600); scene.add(sun)
    const camera = new THREE.PerspectiveCamera(45, 1, 1, 6000)
    camera.position.set(...VIEWS.reset.pos)
    const controls = new OrbitControls(camera, renderer.domElement) // orbit, zoom and pan, mouse and touch
    controls.target.set(...VIEWS.reset.target)
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.autoRotateSpeed = 0.6
    controls.minDistance = 120; controls.maxDistance = 3500
    const graphGroup = new THREE.Group(), axisGroup = new THREE.Group()
    scene.add(graphGroup, axisGroup)
    // faint floor grid
    const grid = new THREE.GridHelper(1600, 32, 0x2a3446, 0x18202c)
    grid.position.y = FLOOR_Y
    ;(grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.55
    scene.add(grid)
    const st = { renderer, labels, scene, camera, controls, graphGroup, axisGroup, dirty: true, fly: null as null | { from: THREE.Vector3; to: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3; start: number; ms: number } }
    three.current = st
    controls.addEventListener('change', () => { st.dirty = true })
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight
      renderer.setSize(w, h); labels.setSize(w, h)
      camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix()
      // refit like the 2D graph: keep the viewing direction, move the camera so the layout fits the free area
      const dir = camera.position.clone().sub(controls.target).normalize()
      camera.position.copy(controls.target.clone().add(dir.multiplyScalar(fitDistance(camera, layoutRadius(), Math.abs(dir.y) < 0.9, topReserve()))))
      for (const l of graphRef.current.links) (l.line?.material as LineMaterial | undefined)?.resolution.set(w, h)
      st.dirty = true
    }
    const ro = new ResizeObserver(resize); ro.observe(el); resize()
    const tb = el.querySelector('.net-toolbar'); if (tb) ro.observe(tb) // the toolbar wrapping changes the room for the axis labels
    // render loop: only redraws when something changed, and pauses while the tab is hidden
    let raf = 0
    let lastDeclutter = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (document.hidden || three.current !== st) return // paused while the tab is hidden; stopped once removed
      if (st.fly) {
        const t = Math.min(1, (now - st.fly.start) / st.fly.ms), e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
        camera.position.lerpVectors(st.fly.from, st.fly.to, e); controls.target.lerpVectors(st.fly.t0, st.fly.t1, e)
        if (t >= 1) st.fly = null
        st.dirty = true
      }
      const moved = controls.update()
      if (!st.dirty && !moved) return
      st.dirty = false
      renderer.render(scene, camera)
      if (now - lastDeclutter > 80) { declutterRef.current(); lastDeclutter = now }
      labels.render(scene, camera)
    }
    raf = requestAnimationFrame(loop)
    const onVis = () => { st.dirty = true }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', onVis)
      controls.dispose(); renderer.dispose()
      el.removeChild(renderer.domElement); el.removeChild(labels.domElement)
      three.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------- axis: "height = overall risk" ----------
  useEffect(() => {
    const st = three.current
    if (!st) return
    st.axisGroup.clear()
    const x = -720, z = -720
    if (p.heightOn) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, HEIGHT_TICKS.at(-2)!.y, z), new THREE.Vector3(x, HEIGHT_TICKS.at(-1)!.y, z)])
      st.axisGroup.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x9aa3b2, transparent: true, opacity: 0.6 })))
      for (const t of HEIGHT_TICKS) {
        const d = document.createElement('div'); d.className = 'net3d-tick'; d.textContent = t.label
        // anchored at its left edge: the text runs inward, toward the graph, instead of past the canvas edge
        const o = new CSS2DObject(d); o.center.set(0, 0.5); o.position.set(x, t.y, z); st.axisGroup.add(o)
        const tick = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, t.y, z), new THREE.Vector3(x + 30, t.y, z)])
        st.axisGroup.add(new THREE.Line(tick, new THREE.LineBasicMaterial({ color: 0x9aa3b2 })))
      }
      const d = document.createElement('div'); d.className = 'net3d-axis-title'; d.textContent = 'height = overall risk'
      const o = new CSS2DObject(d); o.center.set(0, 0.5); o.position.set(x, H3D * 1.3, z); st.axisGroup.add(o)
    }
    st.dirty = true
  }, [p.heightOn])

  // ---------- graph: nodes, edges, layout ----------
  const graph = useMemo(() => {
    const ids = new Set<string>()
    for (const e of p.edges) { ids.add(e.s); ids.add(e.t) }
    const rand = seededRandom(42)
    const nodes: N3[] = [...ids].sort().map((id) => {
      const hub = p.doc.nodes.find((n) => n.id === id)?.kind === 'hub'
      return { id, r: p.nodeRadius(id), hub, x: (rand() - 0.5) * 400, y: (rand() - 0.5) * 400, z3: (rand() - 0.5) * 300, vz: 0 }
    })
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const ws = p.edges.map((e) => strength(e, p.mode) ?? 0)
    const wmax = Math.max(...ws, 1e-12)
    const links: L3[] = p.edges.map((e, i) => ({ source: byId.get(e.s)!, target: byId.get(e.t)!, e, w: ws[i] / wmax, ghost: !!p.ghost?.edge(e.s, e.t) }))
    return { nodes, links }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.doc, p.edges, p.mode, resetKey])

  const yOf = (n: N3) => (propsRef.current.heightOn ? heightOf(propsRef.current.riskOf(n.id), n.hub ? 'hub' : 'country') : n.z3 + H3D / 2)

  useEffect(() => {
    const st = three.current
    if (!st) return
    graphRef.current = graph
    st.graphGroup.clear()
    const sphere = new THREE.SphereGeometry(1, 20, 14), cube = new THREE.BoxGeometry(1.7, 1.7, 1.7), cone = new THREE.ConeGeometry(1, 2.6, 10)
    const w = wrap.current!.clientWidth, h = wrap.current!.clientHeight
    const arrows = showArrows(p.doc)
    for (const n of graph.nodes) {
      const mesh = new THREE.Mesh(n.hub ? cube : sphere, new THREE.MeshLambertMaterial({ color: p.nodeColor(n.id), transparent: true }))
      mesh.scale.setScalar(Math.max(3, n.r * SCALE)); mesh.userData.id = n.id
      st.graphGroup.add(mesh); n.mesh = mesh
      const cc = p.outline ? communityColor(p.doc.metrics[n.id]?.community) : null
      if (cc) { // Louvain community: a translucent colored halo
        const halo = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: cc, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.BackSide }))
        halo.scale.setScalar(Math.max(3, n.r * SCALE) * 1.55); st.graphGroup.add(halo); n.halo = halo
      }
      const d = document.createElement('div'); d.className = 'net3d-label'; d.textContent = p.shortOf(n.id)
      const label = new CSS2DObject(d); label.center.set(-0.15, 0.5); st.graphGroup.add(label); n.label = label
    }
    for (const l of graph.links) {
      const width = edgeWidth(strength(l.e, p.mode), p.doc, p.mode)
      const mat = new LineMaterial({ color: new THREE.Color(l.ghost ? '#F87171' : edgeColor(p.doc, l.e)).getHex(), linewidth: Math.max(1, width), transparent: true, opacity: l.ghost ? 0.45 : 0.55,
        dashed: l.ghost || p.doc.color_rule === 'sanction', dashSize: l.ghost ? 6 : 12, gapSize: l.ghost ? 8 : 8, worldUnits: false })
      mat.resolution.set(w, h)
      const line = new Line2(new LineGeometry(), mat); st.graphGroup.add(line); l.line = line
      if (arrows && !l.ghost) { const a = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: edgeColor(p.doc, l.e), transparent: true, opacity: 0.8 })); a.scale.setScalar(4 + width); st.graphGroup.add(a); l.arrow = a }
    }
    // layout: d3-force on the horizontal plane (x, z); height from the risk score, or a third force axis when height is off
    const s = forceSimulation<N3>(graph.nodes).randomSource(seededRandom(42)).alphaDecay(0.05)
      .force('link', forceLink<N3, L3>(graph.links).distance((l) => 60 + 120 * (1 - Math.sqrt(l.w))).strength((l) => 0.05 + 0.6 * Math.sqrt(l.w)))
      .force('charge', forceManyBody<N3>().strength(-150))
      .force('collide', forceCollide<N3>((n) => n.r + 3))
      .force('x', forceX<N3>(0).strength(0.05)).force('y', forceY<N3>(0).strength(0.05))
      .force('z', (alpha: number) => { // vertical spread for the pure 3D layout: repulsion, link springs, centering
        if (propsRef.current.heightOn) return
        const ns = graph.nodes
        for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
          const a = ns[i], b = ns[j], dz = a.z3 - b.z3 || 0.01
          const d2 = (a.x! - b.x!) ** 2 + (a.y! - b.y!) ** 2 + dz * dz + 1
          const f = (150 * alpha * dz) / (d2 * Math.sqrt(d2)) * 60
          a.vz += f; b.vz -= f
        }
        for (const l of graph.links) { const a = l.source as N3, b = l.target as N3, d = (b.z3 - a.z3) * 0.02 * alpha * (0.2 + l.w); a.vz += d; b.vz -= d }
        for (const n of ns) { n.vz -= n.z3 * 0.01 * alpha; n.vz *= 0.6; n.z3 += n.vz }
      })
    const place = () => {
      for (const n of graph.nodes) {
        const pos = new THREE.Vector3(n.x! * SPREAD, yOf(n), n.y! * SPREAD)
        n.mesh!.position.copy(pos); n.halo?.position.copy(pos)
        n.label!.position.set(pos.x + Math.max(3, n.r * SCALE) + 2, pos.y, pos.z)
      }
      for (const l of graph.links) {
        const a = (l.source as N3).mesh!.position, b = (l.target as N3).mesh!.position
        l.line!.geometry.setPositions([a.x, a.y, a.z, b.x, b.y, b.z]); l.line!.computeLineDistances()
        if (l.arrow) { // sanctions: cone near the target, pointing sender -> target
          const dir = b.clone().sub(a), len = dir.length()
          const back = Math.max(3, (l.target as N3).r * SCALE) + 6
          l.arrow.position.copy(a.clone().add(dir.clone().multiplyScalar(Math.max(0, (len - back) / len))))
          l.arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
        }
      }
      st.dirty = true
    }
    s.on('tick', place)
    s.on('end', () => view('reset')) // frame the settled layout
    if (reducedMotion()) { s.stop(); s.tick(Math.ceil(Math.log(0.001) / Math.log(1 - 0.05))); place(); view('reset') } // no settle animation
    applyStyle()
    return () => { s.stop(); sphere.dispose(); cube.dispose(); cone.dispose()
      for (const o of st.graphGroup.children) { const m = (o as THREE.Mesh).material as THREE.Material | undefined; m?.dispose?.() } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, p.outline, p.heightOn])

  // ---------- highlight, ghosting, hover ----------
  const neighbors = useMemo(() => {
    const s = new Set<string>()
    if (p.highlight) for (const e of p.edges) { if (e.s === p.highlight) s.add(e.t); if (e.t === p.highlight) s.add(e.s) }
    return s
  }, [p.highlight, p.edges])
  const applyStyle = () => {
    const st = three.current
    if (!st) return
    const { highlight: focus, ghost } = propsRef.current
    for (const n of graphRef.current.nodes) {
      const gone = !!ghost?.nodes.has(n.id)
      const dim = !!focus && n.id !== focus && !neighbors.has(n.id)
      const m = n.mesh?.material as THREE.MeshLambertMaterial | undefined
      if (m) { m.opacity = gone ? 0.28 : dim ? 0.16 : 1; m.wireframe = gone; m.color.set(gone ? '#F87171' : propsRef.current.nodeColor(n.id)); m.emissive.set(n.id === focus ? 0x333333 : 0x000000) }
      if (n.halo) (n.halo.material as THREE.MeshBasicMaterial).opacity = dim ? 0.05 : 0.22
    }
    for (const l of graphRef.current.links) {
      const on = !focus || l.e.s === focus || l.e.t === focus
      const mat = l.line?.material as LineMaterial | undefined
      if (mat) mat.opacity = l.ghost ? 0.45 : on ? (focus ? 0.95 : 0.55) : 0.05
      if (l.arrow) (l.arrow.material as THREE.MeshBasicMaterial).opacity = on ? 0.8 : 0.05
    }
    st.dirty = true
  }
  useEffect(applyStyle) // every render: cheap (≈200 nodes)

  /** Labels face the camera (HTML); only hubs, the top N, hovered, selected and its neighbours are candidates; overlaps are hidden. */
  const declutter = () => {
    const st = three.current
    if (!st || !wrap.current) return // a last frame can fire while the view is being removed
    const { labels: top, highlight: focus } = propsRef.current
    const w = wrap.current!.clientWidth, h = wrap.current!.clientHeight
    const rank = (n: N3) => (n.id === focus ? 0 : n.id === hoveredRef.current ? 1 : focus && neighbors.has(n.id) ? 2 : n.hub ? 3 : 4)
    const cands: { id: string; text: string; x: number; y: number; w: number; h: number; bold: boolean; depth: number }[] = []
    for (const n of graphRef.current.nodes) {
      const el = n.label!.element
      const wanted = top.has(n.id) || n.hub || n.id === focus || n.id === hoveredRef.current || (!!focus && neighbors.has(n.id))
      if (!wanted) { n.label!.visible = false; continue }
      const v = n.label!.position.clone().project(st.camera)
      if (v.z > 1) { n.label!.visible = false; continue }
      const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h
      const text = n.id === hoveredRef.current ? propsRef.current.nameOf(n.id) : propsRef.current.shortOf(n.id)
      if (el.textContent !== text) el.textContent = text
      cands.push({ id: n.id, text, x, y: y - 7, w: text.length * 6.4 + 4, h: 14, bold: n.id === focus || n.id === hoveredRef.current, depth: st.camera.position.distanceTo(n.mesh!.position) })
    }
    const order = new Map(graphRef.current.nodes.map((n) => [n.id, n]))
    cands.sort((a, b) => rank(order.get(a.id)!) - rank(order.get(b.id)!) || order.get(b.id)!.r - order.get(a.id)!.r)
    const shown = new Set(placeLabels(cands).map((l) => l.id))
    for (const c of cands) {
      const lab = order.get(c.id)!.label!, el = lab.element
      lab.visible = shown.has(c.id) // the CSS2D renderer owns style.display; visibility goes through the object
      el.style.opacity = String(Math.max(0.35, Math.min(1, 1 - (c.depth - 900) / 2200))) // depth fade
      el.classList.toggle('bold', c.bold)
    }
  }

  const declutterRef = useRef(declutter); declutterRef.current = declutter

  // ---------- pointer ----------
  const ray = useMemo(() => new THREE.Raycaster(), [])
  const pick = (ev: { clientX: number; clientY: number }): N3 | null => {
    const st = three.current
    if (!st) return null
    const r = st.renderer.domElement.getBoundingClientRect()
    ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), st.camera)
    const hit = ray.intersectObjects(graphRef.current.nodes.map((n) => n.mesh!), false)[0]
    return hit ? graphRef.current.nodes.find((n) => n.mesh === hit.object) ?? null : null
  }
  const pickEdge = (ev: { clientX: number; clientY: number }): L3 | null => {
    const st = three.current
    if (!st) return null
    const r = st.renderer.domElement.getBoundingClientRect()
    const mx = ev.clientX - r.left, my = ev.clientY - r.top
    let best: L3 | null = null, bd = 6
    for (const l of graphRef.current.links) {
      const a = (l.source as N3).mesh!.position.clone().project(st.camera), b = (l.target as N3).mesh!.position.clone().project(st.camera)
      const ax = (a.x * 0.5 + 0.5) * r.width, ay = (-a.y * 0.5 + 0.5) * r.height, bx = (b.x * 0.5 + 0.5) * r.width, by = (-b.y * 0.5 + 0.5) * r.height
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy) / (dx * dx + dy * dy || 1)))
      const d = Math.hypot(mx - (ax + t * dx), my - (ay + t * dy))
      if (d < bd) { bd = d; best = l }
    }
    return best
  }
  const flyTo = (pos: THREE.Vector3, target: THREE.Vector3) => {
    const st = three.current
    if (!st) return
    if (reducedMotion()) { st.camera.position.copy(pos); st.controls.target.copy(target); st.dirty = true; return }
    st.fly = { from: st.camera.position.clone(), to: pos, t0: st.controls.target.clone(), t1: target, start: performance.now(), ms: 700 }
  }
  const view = (k: keyof typeof VIEWS) => {
    const st = three.current
    if (!st) return
    const target = new THREE.Vector3(...VIEWS[k].target), dir = new THREE.Vector3(...VIEWS[k].pos).sub(target).normalize()
    flyTo(target.clone().add(dir.multiplyScalar(fitDistance(st.camera, layoutRadius(), k !== 'top', topReserve()))), target)
  }
  useEffect(() => { const st = three.current; if (st) { st.controls.autoRotate = rotate && !reducedMotion(); st.dirty = true } }, [rotate])
  const down = useRef<{ x: number; y: number } | null>(null)

  return (
    <div className="net-graph net3d" ref={wrap} style={p.frame ? { left: p.frame.left, right: p.frame.right, top: p.frame.top, bottom: p.frame.bottom } : undefined}
      role="img" aria-label={`${p.doc.label} network in 3D: ${graph.nodes.length} nodes and ${graph.links.length} edges${p.heightOn ? '; height = overall risk' : ''}. The ranked list in the Networks panel highlights a country from the keyboard.`}
      onPointerDown={(ev) => { if ((ev.target as HTMLElement).tagName === 'CANVAS') down.current = { x: ev.clientX, y: ev.clientY } }}
      onPointerUp={(ev) => {
        const d = down.current; down.current = null
        if (!d || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 4) return // a drag orbits, it doesn't select
        const n = pick(ev)
        if (n) p.onNodeClick(n.id); else p.onBackgroundClick()
      }}
      onDoubleClick={(ev) => { // fly the camera to a node
        const n = pick(ev)
        if (!n) return
        const t = n.mesh!.position.clone(), st = three.current!
        const dir = st.camera.position.clone().sub(st.controls.target).normalize()
        flyTo(t.clone().add(dir.multiplyScalar(260)), t)
      }}
      onPointerMove={(ev) => {
        if (down.current || (ev.target as HTMLElement).tagName !== 'CANVAS') return
        const r = wrap.current!.getBoundingClientRect()
        const n = pick(ev)
        if (n?.id !== hoveredRef.current) { setHovered(n?.id ?? null); if (three.current) three.current.dirty = true }
        if (n) { setTip({ x: ev.clientX - r.left, y: ev.clientY - r.top, lines: p.nodeTooltip(n.id) }); return }
        const l = pickEdge(ev)
        setTip(l ? { x: ev.clientX - r.left, y: ev.clientY - r.top, lines: edgeTooltip(p.doc, l.e, p.nameOf) } : null)
      }}
      onPointerLeave={() => { setTip(null); setHovered(null) }}>
      <div className="net-toolbar" role="toolbar" aria-label="Graph controls">
        <button type="button" className="link-btn net-back" onClick={p.onBack}>← Back to globe</button>
        <DimSwitch dim={p.dim} setDim={p.setDim} />
        <div className="seg" role="group" aria-label="Height">
          <button className={p.heightOn ? 'on' : ''} aria-pressed={p.heightOn} onClick={() => p.setHeightOn(true)} title="Height = overall risk score (unranked below the floor, blocs on top)">Height: risk</button>
          <button className={!p.heightOn ? 'on' : ''} aria-pressed={!p.heightOn} onClick={() => p.setHeightOn(false)} title="Pure 3D force layout">Off</button>
        </div>
        <button type="button" className="link-btn" onClick={() => view('reset')}>Reset camera</button>
        <button type="button" className="link-btn" onClick={() => view('top')} title="Look straight down: a flat, map-like view">Top view</button>
        <button type="button" className="link-btn" onClick={() => view('side')} title="Look from the side: the risk height is clearest">Side view</button>
        <button type="button" className={`link-btn ${rotate ? 'on' : ''}`} aria-pressed={rotate} disabled={reducedMotion()}
          title={reducedMotion() ? 'Off: your system asks for reduced motion' : 'Rotate the view slowly'} onClick={() => setRotate(!rotate)}>Auto-rotate</button>
        <button type="button" className="link-btn" onClick={() => setResetKey((k) => k + 1)} title="Run the layout again from the same seed">Reset layout</button>
        <button type="button" className="link-btn ctg-toggle" disabled title="Contagion is shown in 2D" aria-describedby="ctg-3d-note">Contagion</button>
        <span id="ctg-3d-note" className="net-notice">Contagion is shown in 2D</span>
      </div>
      {tip && <div className="net-tip" style={{ left: Math.min(tip.x + 12, (wrap.current?.clientWidth ?? 800) - 330), top: tip.y + 12 }}>{tip.lines.map((l, i) => <div key={i} className={i ? 'tip-muted' : ''}>{i === 0 ? <b>{l}</b> : l}</div>)}</div>}
    </div>
  )
}
