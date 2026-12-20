// "Graph" layout: 2D force-directed canvas (d3-force) that replaces the globe while active.
// Fixed seed -> reproducible layout; nodes draggable; wheel zoom and drag pan; curved directed edges with arrowheads.
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force'
import { useEffect, useMemo, useRef, useState } from 'react'
import { communityColor, edgeColor, edgeTooltip, edgeWidth, seededRandom, strength, type NetDoc, type NetEdge, type StrengthMode } from '../network'

interface GNode extends SimulationNodeDatum { id: string; r: number; color: string; outline: string | null; hub: boolean }
interface GLink extends SimulationLinkDatum<GNode> { e: NetEdge; w: number; color: string }

interface Props {
  doc: NetDoc
  edges: NetEdge[]
  mode: StrengthMode
  nodeColor: (id: string) => string
  nodeRadius: (id: string) => number
  labels: Set<string>
  outline: boolean
  highlight: string | null
  ego: string | null
  nameOf: (id: string) => string
  onNodeClick: (id: string) => void
}

const TICKS = 300

export default function NetworkGraph(p: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  const [view, setView] = useState({ x: 0, y: 0, k: 1 })
  const [tip, setTip] = useState<{ x: number; y: number; lines: string[] } | null>(null)
  const [, redraw] = useState(0)
  const drag = useRef<{ node: GNode | null; panX: number; panY: number; sx: number; sy: number; moved: boolean } | null>(null)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  // layout: computed synchronously for a fixed number of ticks with a seeded random source (reproducible)
  const graph = useMemo(() => {
    const ids = new Set<string>()
    for (const e of p.edges) { ids.add(e.s); ids.add(e.t) }
    const nodes: GNode[] = [...ids].sort().map((id) => ({ id, r: p.nodeRadius(id), color: p.nodeColor(id), hub: id.startsWith('bloc:') || p.doc.nodes.find((n) => n.id === id)?.kind === 'hub',
      outline: p.outline ? communityColor(p.doc.metrics[id]?.community) : null }))
    const byId = new Map(nodes.map((n) => [n.id, n]))
    const ws = p.edges.map((e) => strength(e, p.mode) ?? 0)
    const wmax = Math.max(...ws, 1e-12)
    const links: GLink[] = p.edges.map((e, i) => ({ source: byId.get(e.s)!, target: byId.get(e.t)!, e, w: ws[i] / wmax, color: edgeColor(p.doc, e) }))
    const sim = forceSimulation<GNode>(nodes).randomSource(seededRandom(42))
      .force('link', forceLink<GNode, GLink>(links).id((n) => n.id).distance((l) => 40 + 90 * (1 - Math.sqrt(l.w))).strength((l) => 0.05 + 0.6 * Math.sqrt(l.w)))
      .force('charge', forceManyBody<GNode>().strength(-60))
      .force('collide', forceCollide<GNode>((n) => n.r + 3))
      .force('x', forceX<GNode>(0).strength(0.04)).force('y', forceY<GNode>(0).strength(0.04))
      .force('center', forceCenter(0, 0))
      .stop()
    for (let i = 0; i < TICKS; i++) sim.tick()
    return { nodes, links, sim }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.doc, p.edges, p.mode, p.outline])

  // fit to view when the network changes
  useEffect(() => {
    const xs = graph.nodes.map((n) => n.x ?? 0), ys = graph.nodes.map((n) => n.y ?? 0)
    if (!xs.length) return
    const w = Math.max(...xs) - Math.min(...xs) + 80, h = Math.max(...ys) - Math.min(...ys) + 80
    const k = Math.min(size.w / w, size.h / h, 2)
    setView({ k, x: size.w / 2 - k * (Math.min(...xs) + Math.max(...xs)) / 2, y: size.h / 2 - k * (Math.min(...ys) + Math.max(...ys)) / 2 })
  }, [graph, size.w, size.h])

  const toScreen = (x: number, y: number) => [view.x + x * view.k, view.y + y * view.k] as const
  const curve = (l: GLink) => {
    const s = l.source as GNode, t = l.target as GNode
    const [x1, y1] = toScreen(s.x ?? 0, s.y ?? 0), [x2, y2] = toScreen(t.x ?? 0, t.y ?? 0)
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1
    const side = p.doc.directed ? 1 : 0.4 // opposite flows bend to opposite sides (the control point is mirrored)
    const cx = (x1 + x2) / 2 - (dy / len) * len * 0.18 * side, cy = (y1 + y2) / 2 + (dx / len) * len * 0.18 * side
    return { x1, y1, x2, y2, cx, cy }
  }

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    c.width = size.w * dpr; c.height = size.h * dpr
    const g = c.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, size.w, size.h)
    const focus = p.ego ?? p.highlight
    for (const l of graph.links) {
      const { x1, y1, x2, y2, cx, cy } = curve(l)
      const touches = !focus || l.e.s === focus || l.e.t === focus
      g.globalAlpha = touches ? 0.85 : 0.12
      g.strokeStyle = l.color
      g.lineWidth = edgeWidth(strength(l.e, p.mode), p.doc, p.mode)
      g.setLineDash(p.doc.color_rule === 'sanction' ? [6, 4] : [])
      g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2, y2); g.stroke()
      if (p.doc.directed) { // arrowhead at the target, along the curve's end tangent, outside the node
        const t = l.target as GNode
        const ang = Math.atan2(y2 - cy, x2 - cx), back = t.r * view.k + 2
        const ax = x2 - Math.cos(ang) * back, ay = y2 - Math.sin(ang) * back, hs = 4 + g.lineWidth
        g.setLineDash([]); g.fillStyle = l.color; g.beginPath()
        g.moveTo(ax, ay); g.lineTo(ax - Math.cos(ang - 0.45) * hs, ay - Math.sin(ang - 0.45) * hs); g.lineTo(ax - Math.cos(ang + 0.45) * hs, ay - Math.sin(ang + 0.45) * hs)
        g.closePath(); g.fill()
      }
    }
    g.setLineDash([]); g.globalAlpha = 1
    for (const n of graph.nodes) {
      const [x, y] = toScreen(n.x ?? 0, n.y ?? 0)
      const dim = focus && n.id !== focus && !graph.links.some((l) => (l.e.s === focus && l.e.t === n.id) || (l.e.t === focus && l.e.s === n.id))
      g.globalAlpha = dim ? 0.25 : 1
      g.fillStyle = n.color
      g.beginPath()
      if (n.hub) g.rect(x - n.r * view.k, y - n.r * view.k, 2 * n.r * view.k, 2 * n.r * view.k)
      else g.arc(x, y, n.r * view.k, 0, Math.PI * 2)
      g.fill()
      g.lineWidth = n.id === focus ? 2.5 : n.outline ? 2 : 0.8
      g.strokeStyle = n.id === focus ? '#ffffff' : n.outline ?? '#0b0f17'
      g.stroke()
      if (p.labels.has(n.id) || n.id === focus) {
        g.font = `${n.id === focus ? 600 : 500} 11px system-ui, sans-serif`
        g.fillStyle = '#e8ecf2'; g.strokeStyle = '#0b0f17'; g.lineWidth = 3
        const label = p.nameOf(n.id)
        g.strokeText(label, x + n.r * view.k + 3, y + 4); g.fillText(label, x + n.r * view.k + 3, y + 4)
      }
    }
    g.globalAlpha = 1
    // eslint-disable-next-line react-hooks/exhaustive-deps
  })

  const nodeAt = (mx: number, my: number) => graph.nodes.find((n) => { const [x, y] = toScreen(n.x ?? 0, n.y ?? 0); return Math.hypot(mx - x, my - y) <= n.r * view.k + 3 }) ?? null
  const edgeAt = (mx: number, my: number) => {
    let best: GLink | null = null, bd = 6
    for (const l of graph.links) {
      const { x1, y1, x2, y2, cx, cy } = curve(l)
      for (let i = 1; i < 20; i++) {
        const t = i / 20, u = 1 - t
        const x = u * u * x1 + 2 * u * t * cx + t * t * x2, y = u * u * y1 + 2 * u * t * cy + t * t * y2
        const d = Math.hypot(mx - x, my - y)
        if (d < bd) { bd = d; best = l }
      }
    }
    return best
  }
  const pos = (ev: React.MouseEvent) => { const r = canvas.current!.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top] as const }

  return (
    <div className="net-graph" ref={wrap}>
      <canvas ref={canvas} style={{ width: size.w, height: size.h }} tabIndex={0} role="img"
        aria-label={`${p.doc.label} network graph: ${graph.nodes.length} nodes, ${graph.links.length} edges. Use the ranked list in the Networks panel to open a country's ego view.`}
        onWheel={(ev) => {
          const [mx, my] = pos(ev)
          const k = Math.max(0.2, Math.min(8, view.k * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)))
          setView({ k, x: mx - ((mx - view.x) * k) / view.k, y: my - ((my - view.y) * k) / view.k })
        }}
        onMouseDown={(ev) => { const [mx, my] = pos(ev); drag.current = { node: nodeAt(mx, my), panX: view.x, panY: view.y, sx: mx, sy: my, moved: false } }}
        onMouseMove={(ev) => {
          const [mx, my] = pos(ev)
          const d = drag.current
          if (d) {
            if (Math.hypot(mx - d.sx, my - d.sy) > 3) d.moved = true
            if (d.node) { d.node.x = (mx - view.x) / view.k; d.node.y = (my - view.y) / view.k; redraw((n) => n + 1) }
            else setView({ ...view, x: d.panX + mx - d.sx, y: d.panY + my - d.sy })
            return
          }
          const n = nodeAt(mx, my)
          if (n) { const m = p.doc.metrics[n.id]; setTip({ x: mx, y: my, lines: [p.nameOf(n.id), m ? `Weighted degree in this network: ${p.doc.unit === 'US$' ? `$${(m.deg / 1e9).toFixed(1)}B` : m.deg}` : 'no data'] }); return }
          const l = edgeAt(mx, my)
          setTip(l ? { x: mx, y: my, lines: edgeTooltip(p.doc, l.e, p.nameOf) } : null)
        }}
        onMouseUp={(ev) => {
          const d = drag.current
          drag.current = null
          if (d && !d.moved) { const [mx, my] = pos(ev); const n = nodeAt(mx, my); if (n) p.onNodeClick(n.id) }
        }}
        onMouseLeave={() => { drag.current = null; setTip(null) }} />
      {tip && <div className="net-tip" style={{ left: tip.x + 12, top: tip.y + 12 }}>{tip.lines.map((l, i) => <div key={i} className={i ? 'tip-muted' : ''}>{i === 0 ? <b>{l}</b> : l}</div>)}</div>}
    </div>
  )
}
