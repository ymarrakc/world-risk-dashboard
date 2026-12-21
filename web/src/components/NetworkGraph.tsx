// Networks view: a full-size 2D force-directed graph that replaces the globe while Networks is on.
// d3-force with a seeded random source (reproducible), a short settle animation (alpha decays to rest in ~1.5 s,
// then the simulation stops: no endless jitter), drag to pin, wheel zoom, drag-to-pan, click to highlight.
import { reducedMotion } from '../motion'
import type { Dim } from '../net3d'
import DimSwitch from './DimSwitch'
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force'
import { useEffect, useMemo, useRef, useState } from 'react'
import { communityColor, edgeColor, edgeTooltip, edgeWidth, fitView, placeLabels, seededRandom, showArrows, strength, type NetDoc, type NetEdge, type StrengthMode } from '../network'

export type GraphLayout = 'force' | 'map'
interface GNode extends SimulationNodeDatum { id: string; r: number; color: string; outline: string | null; hub: boolean; pinned: boolean }
interface GLink extends SimulationLinkDatum<GNode> { e: NetEdge; w: number; color: string; width: number }

interface Props {
  doc: NetDoc
  edges: NetEdge[]
  mode: StrengthMode
  nodeColor: (id: string) => string
  nodeRadius: (id: string) => number
  /** labelled by default (top N by weighted degree); hovered and highlighted nodes are always labelled */
  labels: Set<string>
  outline: boolean
  highlight: string | null
  nameOf: (id: string) => string
  /** short label names ("United Kingdom", "China"); full names show on hover */
  shortOf: (id: string) => string
  nodeTooltip: (id: string) => string[]
  /** country positions for the "Map position" layout */
  positions: Map<string, { lat: number; lng: number }>
  /** shift = Shift was held (Contagion: add or remove an origin) */
  onNodeClick: (id: string, shift?: boolean) => void
  onBackgroundClick: () => void
  onBack: () => void
  /** the free screen area (px from each edge) left by the sidebar, country panel, header and footer: the canvas fills it */
  frame?: { left: number; right: number; top: number; bottom: number }
  /** Disruption (what if): removed nodes and cut edges, drawn ghosted (faint, dashed) */
  ghost?: { nodes: Set<string>; edge: (s: string, t: string) => boolean } | null
  /** 2D / 3D switch and a short notice (e.g. "3D needs WebGL") */
  dim?: Dim
  setDim?: (d: Dim) => void
  notice?: string | null
  /** Contagion: origins get a white ring; edges passing on impact this round ("supplier>buyer") are highlighted */
  rings?: Set<string>
  hot?: Set<string>
  /** the Contagion toggle in the toolbar (Networks view only) */
  contagion?: { on: boolean; available: boolean; onToggle: () => void; note?: string }
}

/** alpha decay chosen so the layout settles in about 135 ticks (~2 s at 60 fps), then the simulation stops */
export const SETTLE_DECAY = 0.05
const MAP_SCALE = 4 // px per degree before fitting

export default function NetworkGraph(p: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const view = useRef({ x: 0, y: 0, k: 1 })
  const [layout, setLayout] = useState<GraphLayout>('force')
  const [resetKey, setResetKey] = useState(0)
  const [tip, setTip] = useState<{ x: number; y: number; lines: string[] } | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const memory = useRef(new Map<string, { x: number; y: number; pinned: boolean }>()) // positions survive filter changes
  const drag = useRef<{ node: GNode | null; panX: number; panY: number; sx: number; sy: number; moved: boolean } | null>(null)
  const sim = useRef<Simulation<GNode, GLink> | null>(null)
  const draw = useRef<() => void>(() => {})

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  const graph = useMemo(() => {
    const ids = new Set<string>()
    for (const e of p.edges) { ids.add(e.s); ids.add(e.t) }
    const rand = seededRandom(42)
    const nodes: GNode[] = [...ids].sort().map((id) => {
      const m = memory.current.get(id)
      const pos = p.positions.get(id)
      const node: GNode = { id, r: p.nodeRadius(id), color: p.nodeColor(id), hub: p.doc.nodes.find((n) => n.id === id)?.kind === 'hub',
        outline: p.outline ? communityColor(p.doc.metrics[id]?.community) : null, pinned: false,
        x: m?.x ?? (rand() - 0.5) * 400, y: m?.y ?? (rand() - 0.5) * 400 }
      if (layout === 'map' && pos) { node.fx = pos.lng * MAP_SCALE; node.fy = -pos.lat * MAP_SCALE; node.x = node.fx; node.y = node.fy }
      else if (m?.pinned) { node.fx = m.x; node.fy = m.y; node.pinned = true }
      return node
    })
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const ws = p.edges.map((e) => strength(e, p.mode) ?? 0)
    const wmax = Math.max(...ws, 1e-12)
    const links: GLink[] = p.edges.map((e, i) => ({ source: byId.get(e.s)!, target: byId.get(e.t)!, e, w: ws[i] / wmax, color: edgeColor(p.doc, e),
      width: edgeWidth(ws[i], p.doc, p.mode) }))
    return { nodes, links }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.doc, p.edges, p.mode, p.outline, layout, resetKey])

  // the simulation's callbacks outlive a render: they read the current size through a ref
  const sizeRef = useRef(size)
  sizeRef.current = size
  const TOOLBAR = 92 // the graph toolbar sits near the top of the canvas, below the caption
  const fit = () => {
    const { w, h } = sizeRef.current
    const v = fitView(graph.nodes.map((n) => ({ x: n.x ?? 0, y: n.y ?? 0, r: n.r })), w, Math.max(120, h - TOOLBAR), 40)
    view.current = { ...v, y: v.y + TOOLBAR }
  }

  // simulation: a short settle animation, then it stops (no endless jitter)
  useEffect(() => {
    sim.current?.stop()
    const s = forceSimulation<GNode>(graph.nodes).randomSource(seededRandom(42)).alphaDecay(SETTLE_DECAY)
      .force('link', forceLink<GNode, GLink>(graph.links).distance((l) => 60 + 120 * (1 - Math.sqrt(l.w))).strength((l) => 0.05 + 0.6 * Math.sqrt(l.w)))
      .force('charge', forceManyBody<GNode>().strength(-150))
      .force('collide', forceCollide<GNode>((n) => n.r + 3))
      .force('x', forceX<GNode>(0).strength(0.05)).force('y', forceY<GNode>(0).strength(0.05))
    if (layout === 'map') s.alpha(0)
    let fitted = false
    s.on('tick', () => {
      if (!fitted && s.alpha() < 0.3) { fit(); fitted = true }
      draw.current()
    })
    s.on('end', () => {
      for (const n of graph.nodes) memory.current.set(n.id, { x: n.x ?? 0, y: n.y ?? 0, pinned: n.pinned })
      fit() // the settled layout is framed in the visible area
      draw.current()
    })
    sim.current = s
    fit()
    if (layout === 'map') { s.stop(); draw.current() }
    else if (reducedMotion()) { // reduced motion: compute the settled layout at once, no settle animation
      s.stop(); s.tick(Math.ceil(Math.log(0.001) / Math.log(1 - SETTLE_DECAY)))
      for (const n of graph.nodes) memory.current.set(n.id, { x: n.x ?? 0, y: n.y ?? 0, pinned: n.pinned })
      fit(); draw.current()
    }
    return () => { s.stop() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph])

  useEffect(() => { fit(); draw.current() }, [size.w, size.h]) // eslint-disable-line react-hooks/exhaustive-deps

  const toScreen = (x: number, y: number) => [view.current.x + x * view.current.k, view.current.y + y * view.current.k] as const
  const curve = (l: GLink) => {
    const s = l.source as GNode, t = l.target as GNode
    const [x1, y1] = toScreen(s.x ?? 0, s.y ?? 0), [x2, y2] = toScreen(t.x ?? 0, t.y ?? 0)
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1
    const bend = p.doc.directed ? 0.16 : 0.06 // opposite flows bend to opposite sides (the control point is mirrored)
    return { x1, y1, x2, y2, cx: (x1 + x2) / 2 - (dy / len) * len * bend, cy: (y1 + y2) / 2 + (dx / len) * len * bend }
  }
  const focus = p.highlight
  const neighbors = useMemo(() => {
    const s = new Set<string>()
    if (focus) for (const l of graph.links) { if (l.e.s === focus) s.add(l.e.t); if (l.e.t === focus) s.add(l.e.s) }
    return s
  }, [focus, graph])

  // a recoloring or new highlights only need a redraw (no new layout)
  useEffect(() => { draw.current() }, [p.nodeColor, p.rings, p.hot])

  draw.current = () => {
    const c = canvas.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    if (c.width !== size.w * dpr) { c.width = size.w * dpr; c.height = size.h * dpr }
    const g = c.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, size.w, size.h)
    const arrows = showArrows(p.doc)
    for (const l of graph.links) {
      const { x1, y1, x2, y2, cx, cy } = curve(l)
      const on = !focus || l.e.s === focus || l.e.t === focus
      const ghosted = !!p.ghost?.edge(l.e.s, l.e.t)
      const hot = !!p.hot?.has(`${l.e.s}>${l.e.t}`)
      g.globalAlpha = ghosted ? 0.35 : hot ? 0.95 : p.hot ? (on ? 0.22 : 0.05) : on ? (focus ? 0.95 : 0.55) : 0.06
      g.strokeStyle = ghosted ? '#F87171' : hot ? '#74e7e4' : l.color
      g.lineWidth = ghosted ? Math.max(1, l.width) : hot ? Math.max(1.6, l.width) : l.width
      g.setLineDash(ghosted ? [2, 4] : p.doc.color_rule === 'sanction' ? [6, 4] : [])
      g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); g.stroke()
      if (arrows) {
        const t = l.target as GNode
        const ang = Math.atan2(y2 - cy, x2 - cx), back = t.r * view.current.k + 2
        const ax = x2 - Math.cos(ang) * back, ay = y2 - Math.sin(ang) * back, hs = 5 + l.width
        g.setLineDash([]); g.fillStyle = l.color; g.beginPath()
        g.moveTo(ax, ay); g.lineTo(ax - Math.cos(ang - 0.45) * hs, ay - Math.sin(ang - 0.45) * hs); g.lineTo(ax - Math.cos(ang + 0.45) * hs, ay - Math.sin(ang + 0.45) * hs)
        g.closePath(); g.fill()
      }
    }
    g.setLineDash([])
    for (const n of graph.nodes) {
      const [x, y] = toScreen(n.x ?? 0, n.y ?? 0)
      const r = Math.max(2.5, n.r * view.current.k) // stays visible when the frame is narrow
      const dim = !!focus && n.id !== focus && !neighbors.has(n.id)
      const gone = !!p.ghost?.nodes.has(n.id)
      g.globalAlpha = gone ? 0.3 : dim ? 0.18 : 1
      g.fillStyle = p.nodeColor(n.id) // read live, so a recoloring (Contagion rounds) needs no new layout
      g.beginPath()
      if (n.hub) g.rect(x - r, y - r, 2 * r, 2 * r); else g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
      const ring = !!p.rings?.has(n.id)
      g.lineWidth = n.id === focus || ring ? 3 : gone ? 2 : n.outline ? 2.2 : 0.8
      g.strokeStyle = n.id === focus || ring ? '#ffffff' : gone ? '#F87171' : n.outline ?? '#0b0f17'
      if (gone) g.setLineDash([3, 3])
      g.stroke()
      g.setLineDash([])
      if (n.pinned && layout === 'force') { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x + r * 0.7, y - r * 0.7, 2, 0, Math.PI * 2); g.fill() }
    }
    // labels: priority order, overlapping ones skipped (collision avoidance)
    g.globalAlpha = 1
    g.font = '500 11px system-ui, sans-serif'
    const rank = (n: GNode) => (n.id === focus ? 0 : n.id === hovered ? 1 : focus && neighbors.has(n.id) ? 2 : n.hub ? 3 : 4)
    const cands = graph.nodes
      .filter((n) => p.labels.has(n.id) || n.id === focus || n.id === hovered || (focus && neighbors.has(n.id)) || n.hub)
      .sort((a, b) => rank(a) - rank(b) || b.r - a.r)
      .map((n) => {
        const [x, y] = toScreen(n.x ?? 0, n.y ?? 0)
        const r = Math.max(3, n.r * view.current.k)
        const text = n.id === hovered ? p.nameOf(n.id) : p.shortOf(n.id)
        return { id: n.id, text, x: x + r + 3, y: y - 7, w: g.measureText(text).width, h: 14, bold: n.id === focus || n.id === hovered }
      })
    for (const l of placeLabels(cands)) {
      g.font = `${l.bold ? 600 : 500} 11px system-ui, sans-serif`
      g.fillStyle = '#e8ecf2'; g.strokeStyle = '#0b0f17'; g.lineWidth = 3
      g.strokeText(l.text, l.x, l.y + 11); g.fillText(l.text, l.x, l.y + 11)
    }
    g.globalAlpha = 1
  }
  useEffect(() => { draw.current() })

  const nodeAt = (mx: number, my: number) => {
    for (let i = graph.nodes.length - 1; i >= 0; i--) {
      const n = graph.nodes[i]
      const [x, y] = toScreen(n.x ?? 0, n.y ?? 0)
      if (Math.hypot(mx - x, my - y) <= n.r * view.current.k + 3) return n
    }
    return null
  }
  const edgeAt = (mx: number, my: number) => {
    let best: GLink | null = null, bd = 6
    for (const l of graph.links) {
      const { x1, y1, x2, y2, cx, cy } = curve(l)
      for (let i = 1; i < 20; i++) {
        const t = i / 20, u = 1 - t
        const d = Math.hypot(mx - (u * u * x1 + 2 * u * t * cx + t * t * x2), my - (u * u * y1 + 2 * u * t * cy + t * t * y2))
        if (d < bd) { bd = d; best = l }
      }
    }
    return best
  }
  const pos = (ev: React.MouseEvent) => { const r = canvas.current!.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top] as const }

  return (
    <div className="net-graph" ref={wrap} style={p.frame ? { left: p.frame.left, right: p.frame.right, top: p.frame.top, bottom: p.frame.bottom } : undefined}>
      <canvas ref={canvas} style={{ width: size.w, height: size.h }} tabIndex={0} role="img"
        aria-label={`${p.doc.label} network graph: ${graph.nodes.length} nodes and ${graph.links.length} edges. The ranked list in the Networks panel highlights a country from the keyboard.`}
        onWheel={(ev) => {
          const [mx, my] = pos(ev)
          const v = view.current
          const k = Math.max(0.15, Math.min(10, v.k * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)))
          view.current = { k, x: mx - ((mx - v.x) * k) / v.k, y: my - ((my - v.y) * k) / v.k }
          draw.current()
        }}
        onMouseDown={(ev) => {
          const [mx, my] = pos(ev)
          drag.current = { node: layout === 'force' ? nodeAt(mx, my) : null, panX: view.current.x, panY: view.current.y, sx: mx, sy: my, moved: false }
        }}
        onMouseMove={(ev) => {
          const [mx, my] = pos(ev)
          const d = drag.current
          if (d) {
            if (Math.hypot(mx - d.sx, my - d.sy) > 3) d.moved = true
            if (d.node && d.moved) { // drag pins the node where it is dropped
              d.node.fx = (mx - view.current.x) / view.current.k; d.node.fy = (my - view.current.y) / view.current.k; d.node.pinned = true
              d.node.x = d.node.fx; d.node.y = d.node.fy
              sim.current?.alphaTarget(0.08).restart()
            } else if (!d.node) { view.current = { ...view.current, x: d.panX + mx - d.sx, y: d.panY + my - d.sy }; draw.current() }
            setTip(null)
            return
          }
          const n = nodeAt(mx, my)
          setHovered(n?.id ?? null)
          if (n) { setTip({ x: mx, y: my, lines: p.nodeTooltip(n.id) }); return }
          const l = edgeAt(mx, my)
          setTip(l ? { x: mx, y: my, lines: edgeTooltip(p.doc, l.e, p.nameOf) } : null)
        }}
        onMouseUp={(ev) => {
          const d = drag.current
          drag.current = null
          sim.current?.alphaTarget(0)
          if (d?.node && d.moved) { memory.current.set(d.node.id, { x: d.node.x ?? 0, y: d.node.y ?? 0, pinned: true }); return }
          if (d && !d.moved) { const [mx, my] = pos(ev); const n = nodeAt(mx, my); if (n) p.onNodeClick(n.id, ev.shiftKey); else p.onBackgroundClick() }
        }}
        onMouseLeave={() => { drag.current = null; sim.current?.alphaTarget(0); setTip(null); setHovered(null) }} />
      <div className="net-toolbar" role="toolbar" aria-label="Graph controls">
        <button type="button" className="link-btn net-back" onClick={p.onBack}>← Back to globe</button>
        {p.setDim && <DimSwitch dim={p.dim ?? '2d'} setDim={p.setDim} />}
        <div className="seg" role="group" aria-label="Graph layout">
          <button className={layout === 'force' ? 'on' : ''} aria-pressed={layout === 'force'} onClick={() => setLayout('force')}>Force</button>
          <button className={layout === 'map' ? 'on' : ''} aria-pressed={layout === 'map'} onClick={() => setLayout('map')}>Map position</button>
        </div>
        <button type="button" className="link-btn" onClick={() => { memory.current.clear(); setResetKey((k) => k + 1) }}
          title="Unpin every node and run the layout again from the same seed">Reset layout</button>
        {p.contagion && (
          <button type="button" className={`link-btn ctg-toggle ${p.contagion.on ? 'on' : ''}`} aria-pressed={p.contagion.on} disabled={!p.contagion.available}
            title={p.contagion.available ? 'If a country (or a chokepoint) is hit, who is hit next? A stylized exposure model, not a forecast' : p.contagion.note}
            onClick={p.contagion.onToggle}>Contagion</button>
        )}
        {p.notice && <span className="net-notice" role="status">{p.notice}</span>}
      </div>
      {tip && <div className="net-tip" style={{ left: Math.min(tip.x + 12, size.w - 330), top: tip.y + 12 }}>{tip.lines.map((l, i) => <div key={i} className={i ? 'tip-muted' : ''}>{i === 0 ? <b>{l}</b> : l}</div>)}</div>}
    </div>
  )
}
