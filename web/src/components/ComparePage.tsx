// Compare page (#/compare/AAA/BBB), redesign: top bar, hero, "Between them", one shared map canvas, rows.
// Country A = teal, country B = lime. Red/amber/violet/pink/sky appear only inside the "Between them" cards,
// where they are the Relations-legend stripe colors.
import { shortName } from '../network'
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ACCENT_A, ACCENT_B, betterOf, buildShape, differenceLine, driversLine, largerSentence, layoutMaps, NA, px, pxPath,
  scaleBarKm, shareAndRank, type MapShape, type Placement, type ScaleMode,
} from '../compare'
import { admin1Loader } from '../data'
import { fmtValue, pct } from '../format'
import { hsShort } from '../hsShort'
import { currencyKind } from '../profile'
import { relationView } from '../relations'
import { BLOC_STRIPE, focusBlocs, relationStripes, STRIPE_CONFLICT, STRIPE_OTHER_BLOC, STRIPE_SANCTION, STRIPE_TREATY } from '../relstripes'
import { normalizeWeights, PILLARS, type Scored } from '../score'
import { rankInfo, rankSentence } from '../stats'
import type { Admin1File, Country, Dataset, IndicatorDef, PillarId, Weights } from '../types'
import { stripeSwatch } from './RelationsLegend'

interface Props {
  ds: Dataset
  a: string
  b: string
  weights: Weights
  setWeights: (w: Weights) => void
  scored: Map<string, Scored>
  onBack: () => void
  onSwap: () => void
  /** injected in tests (no network); otherwise loaded from data/admin1 */
  files?: Record<string, Admin1File>
  /** viewport width (tests); otherwise window.innerWidth, tracked on resize */
  width?: number
}

const ENERGY_LABEL: Record<string, string> = {
  coal: 'Coal', oil: 'Oil', gas: 'Gas', nuclear: 'Nuclear', hydro: 'Hydro', wind: 'Wind', solar: 'Solar',
  biofuel: 'Biofuels', other_renewables: 'Other renewables',
}

/** Compact weights control: "Weights: default" + Reset; the line expands the four sliders inline. */
export function WeightsControl({ weights, defaults, labels, setWeights, initiallyOpen = false }: {
  weights: Weights; defaults: Weights; labels: Record<PillarId, string>; setWeights: (w: Weights) => void; initiallyOpen?: boolean
}) {
  const [open, setOpen] = useState(initiallyOpen)
  const isDefault = PILLARS.every((q) => Math.abs(weights[q] - defaults[q]) < 1e-9)
  let norm: Weights | null = null
  try { norm = normalizeWeights(weights) } catch { norm = null }
  return (
    <div className={`cmp-weights ${open ? 'open' : ''}`}>
      <button type="button" className="cmp-weights-line" aria-expanded={open} onClick={() => setOpen(!open)}>
        Weights: {isDefault ? 'default' : 'custom'} <span className="cmp-caret">{open ? '▴' : '▾'}</span>
      </button>
      <button type="button" className="link-btn small" onClick={() => setWeights({ ...defaults })} disabled={isDefault}>Reset</button>
      {open && (
        <div className="cmp-sliders" role="group" aria-label="Pillar weights">
          {PILLARS.map((q) => (
            <label key={q} className="cmp-w">
              <span>{labels[q] ?? q}</span>
              <input type="range" min={0} max={100} step={1} value={Math.round(weights[q] * 100)} aria-label={`${labels[q] ?? q} weight`}
                onChange={(e) => setWeights({ ...weights, [q]: Number(e.target.value) / 100 })} />
              <span className="muted">{norm ? `${Math.round(norm[q] * 100)}%` : '—'}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

function useWidth(fixed?: number): number {
  const [w, setW] = useState(() => fixed ?? (typeof window !== 'undefined' ? window.innerWidth : 1440))
  useEffect(() => {
    if (fixed != null) return
    const on = () => setW(window.innerWidth)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [fixed])
  return fixed ?? w
}

/** One shared canvas, both countries at one km-per-pixel (or fit to frame), common baseline, tight crop. */
function MapCanvas({ A, B, sa, sb, mode, W, stacked, ds }: { A: Country; B: Country; sa: MapShape; sb: MapShape; mode: ScaleMode; W: number; stacked: boolean; ds: Dataset }) {
  const L = layoutMaps(sa, sb, mode, W, stacked)
  const disputed = (s: MapShape) => (ds.disputed?.features ?? []).filter((f) => {
    const ring = (f.geometry.type === 'Polygon' ? (f.geometry.coordinates as number[][][])[0] : (f.geometry.coordinates as number[][][][])[0][0])
    const cx = ring.reduce((t, q) => t + q[0], 0) / ring.length, cy = ring.reduce((t, q) => t + q[1], 0) / ring.length
    return cx >= s.geoBox.x0 && cx <= s.geoBox.x1 && cy >= s.geoBox.y0 && cy <= s.geoBox.y1
  })
  const draw = (c: Country, s: MapShape, p: Placement, accent: string) => (
    <g key={c.iso3} aria-label={`${c.name} map`}>
      {s.regions.map((r, i) => (
        <path key={i} d={pxPath(s, p, r.rings)} fill={accent} fillOpacity={0.26} stroke={accent} strokeOpacity={0.55} strokeWidth={0.6} className="cmp-region">
          <title>{r.name}</title>
        </path>
      ))}
      {disputed(s).map((f, i) => {
        const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as [number, number][][][]
        const d = polys.map((poly) => pxPath(s, p, poly.map((ring) => ring.map((q) => s.proj(q))))).join('')
        return <path key={`d${i}`} d={d} fill="url(#cmp-dots)" stroke="#d6dae2" strokeOpacity={0.7} strokeDasharray="3 2" strokeWidth={0.7}><title>{f.properties.name}: {f.properties.note}{f.properties.un_note ? ` ${f.properties.un_note}` : ''}</title></path>
      })}
      {(() => {
        // capital first; a city label that would overlap an earlier one keeps its dot (name on hover)
        const placed: [number, number, number][] = []
        return s.cities.map((ct) => {
          const [x, y] = px(s, p, ct.xy)
          const w = ct.name.length * 5.6
          const free = !placed.some(([px0, py0, pw]) => x + 5 < px0 + pw + 4 && px0 < x + 5 + w + 4 && Math.abs(y - py0) < 12)
          if (free) placed.push([x + 5, y, w])
          return (
            <g key={ct.name}>
              <circle cx={x} cy={y} r={ct.capital ? 3 : 2.2} className={ct.capital ? 'cmp-capital' : 'cmp-city'}><title>{ct.name}</title></circle>
              {free && <text x={x + 5} y={y + 3} className={`cmp-label ${ct.capital ? 'cap' : ''}`}>{ct.name}</text>}
            </g>
          )
        })
      })()}
    </g>
  )
  const insetFor = (c: Country, s: MapShape, p: Placement, accent: string) => {
    // magnified copy (not to scale) next to the true-scale shape, which keeps a locator ring
    const bw = 150, bh = 110
    const kk = Math.min((bw - 16) / Math.max(1, s.box.x1 - s.box.x0), (bh - 26) / Math.max(1, s.box.y1 - s.box.y0))
    const cellX = stacked ? (W - bw) / 2 + 90 : (c.iso3 === A.iso3 ? 22 : W / 2 + 11) + 8
    const ip: Placement = { k: kk, ox: cellX + (bw - (s.box.x1 - s.box.x0) * kk) / 2, oy: (stacked ? p.oy - bh + 8 : 22) + 8 }
    const [lx, ly] = px(s, p, [(s.box.x0 + s.box.x1) / 2, (s.box.y0 + s.box.y1) / 2])
    return (
      <g className="cmp-inset-g">
        <circle cx={lx} cy={ly} r={9} className="cmp-locator" />
        <rect x={cellX} y={ip.oy - 8} width={bw} height={bh} className="cmp-inset" />
        {s.regions.map((r, i) => <path key={i} d={pxPath(s, ip, r.rings)} fill={accent} fillOpacity={0.3} stroke={accent} strokeOpacity={0.7} strokeWidth={0.6} />)}
        <text x={cellX + 6} y={ip.oy - 8 + bh - 6} className="cmp-inset-label">{c.name}: inset, not to scale</text>
      </g>
    )
  }
  const bar = mode === 'true' ? scaleBarKm(L.a.k, W) : null
  return (
    <svg className="cmp-canvas" width={W} height={L.H + 22} viewBox={`0 0 ${W} ${L.H + 22}`} role="img" aria-label={`${A.name} and ${B.name} maps`}>
      <defs>
        <pattern id="cmp-dots" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="0.8" fill="#d6dae2" fillOpacity="0.8" /></pattern>
      </defs>
      {draw(A, sa, L.a, ACCENT_A)}
      {draw(B, sb, L.b, ACCENT_B)}
      {L.inset === 'a' && insetFor(A, sa, L.a, ACCENT_A)}
      {L.inset === 'b' && insetFor(B, sb, L.b, ACCENT_B)}
      {bar && (
        <g transform={`translate(22,${L.H + 6})`} className="cmp-scalebar">
          <path d={`M0,0V6H${(bar * L.a.k).toFixed(1)}V0`} />
          <text x={bar * L.a.k + 6} y={8}>{bar.toLocaleString('en-US')} km</text>
        </g>
      )}
    </svg>
  )
}

const shareTxt = (x: number) => (x < 0.1 ? '<0.1%' : `${x.toFixed(x >= 10 ? 0 : 1)}%`)

const val = (c: Country, id: string, unit: string) => {
  const v = c.indicators[id]
  return v ? <>{fmtValue(v.value, unit)} <span className="muted small">{v.year}</span></> : NA
}

export default function ComparePage(p: Props) {
  const { ds, a, b } = p
  const byIso = useMemo(() => new Map(ds.countries.map((c) => [c.iso3, c])), [ds.countries])
  const A = byIso.get(a)!, B = byIso.get(b)!
  const vw = useWidth(p.width)
  const stacked = vw <= 1024
  const W = Math.min(1100, vw - 48)
  const [mode, setMode] = useState<ScaleMode>('true')
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const toggle = (k: string) => setOpen((s) => ({ ...s, [k]: !s[k] }))
  const [files, setFiles] = useState<Record<string, Admin1File | null>>(p.files ?? {})
  useEffect(() => {
    if (p.files) return
    let live = true
    for (const iso of [a, b]) {
      if (files[iso] !== undefined) continue
      admin1Loader().load(iso).then((f) => { if (live) setFiles((s) => ({ ...s, [iso]: f })) })
    }
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, b, p.files])
  const outline = (iso: string) => ds.geo.features.find((f) => f.properties.iso3 === iso)?.geometry ?? null
  const shapes = useMemo(() => {
    const fa = files[a], fb = files[b]
    return fa && fb ? { a: buildShape(fa, outline(a) as never), b: buildShape(fb, outline(b) as never) } : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files, a, b])

  const labels = (ds.meta.pillar_labels ?? {}) as Record<PillarId, string>
  const nRanked = ds.meta.counts.countries - ds.meta.counts.insufficient
  const sc = (c: Country) => (c.insufficient ? null : p.scored.get(c.iso3) ?? null)
  const sA = sc(A), sB = sc(B)
  const ranked = !!sA?.rank && !!sB?.rank
  const diff = ranked ? differenceLine(A.name, sA!.overall, B.name, sB!.overall) : null
  let norm: Weights | null = null
  try { norm = normalizeWeights(p.weights) } catch { norm = null }
  const drivers = ranked && norm ? driversLine(A.pillars, B.pillars, norm, labels) : null
  const nameOf = (c: string) => byIso.get(c)?.name ?? ds.trade?.partner_names[c] ?? ds.relations?.blocs[c]?.name ?? c

  // ---- between them ----
  const blocs = ds.alliances?.blocs ?? []
  const treaties = ds.treaties?.treaties ?? []
  const tie = useMemo(() => relationStripes(a, relationView(a, ds.relations ?? null), blocs, treaties, nameOf).get(b),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [a, b, ds])
  const tradeYear = ds.trade?.countries[a]?.year ?? ds.trade?.countries[b]?.year
  const trAB = shareAndRank(ds.trade?.countries[a]?.shares, b) // B's share of A's trade
  const trBA = shareAndRank(ds.trade?.countries[b]?.shares, a)
  const sharedBlocs = focusBlocs(a, blocs).filter((bl) => bl.members.some((m) => m.iso3 === b && m.status === 'member'))
  const sharedTreaties = treaties.filter((t) => t.parties.includes(a) && t.parties.includes(b))
  const own = (c: Country) => blocs.filter((bl) => bl.members.some((m) => m.iso3 === c.iso3 && m.status === 'member')).map((bl) => bl.id)
  const hostile = tie?.hostileText ?? []

  // ---- rows ----
  const defs = new Map([...ds.meta.context_indicators, ...ds.meta.scored_indicators].map((d) => [d.id, d]))
  const row = (key: string, label: ReactNode, va: ReactNode, vb: ReactNode, better: 'a' | 'b' | null = null, extra?: ReactNode) => (
    <Fragment key={key}>
      <div className={`cmp-v a ${better === 'a' ? 'better' : ''}`}>{va}</div>
      <div className="cmp-l">{label}</div>
      <div className={`cmp-v b ${better === 'b' ? 'better' : ''}`}>{vb}</div>
      {extra}
    </Fragment>
  )
  const indRow = (id: string, label?: string) => {
    const d = defs.get(id)
    if (!d) return null
    return row(id, label ?? d.short ?? d.label, val(A, id, d.unit), val(B, id, d.unit), betterOf(id, A.indicators[id]?.value, B.indicators[id]?.value))
  }
  const group = (title: string) => <div key={`g-${title}`} className="cmp-group">{title}</div>
  const bar = (v: number | null, side: 'a' | 'b') => v == null ? <span className="cmp-na">{NA}</span> : (
    <span className={`cmp-pbar ${side}`}>
      <span className="track"><i style={{ width: `${Math.max(1, v)}%`, background: side === 'a' ? ACCENT_A : ACCENT_B }} /></span>
      <b>{v.toFixed(0)}</b>
    </span>
  )
  const drill = (q: PillarId) => {
    const inds = ds.meta.scored_indicators.filter((d) => d.pillar === q)
    const sub = (k: 'security' | 'dependency') => inds.filter((d) => d.subscore === k)
    const line = (d: IndicatorDef) => indRow(d.id, d.label) ?? null
    if (q !== 'geopolitical') return <>{inds.map(line)}</>
    const sv = (c: Country, k: 'security' | 'dependency') => c.subscores?.[k] == null ? NA : (c.subscores[k] as number).toFixed(0)
    const noDep = [A, B].filter((c) => c.subscores?.dependency == null)
    return (
      <>
        {row('sub-sec', <b>{ds.meta.subscores?.security ?? 'Security & sanctions'}</b>, sv(A, 'security'), sv(B, 'security'))}
        {sub('security').map(line)}
        {row('sub-dep', <b>{ds.meta.subscores?.dependency ?? 'Trade & dependency'}</b>, sv(A, 'dependency'), sv(B, 'dependency'))}
        {sub('dependency').map(line)}
        {noDep.length > 0 && <div className="cmp-drill-note">Trade &amp; dependency is not available for {noDep.map((c) => c.name).join(' and ')}, so the
          Geopolitical pillar is not available there: it is not scored on security alone.</div>}
      </>
    )
  }
  const currency = (c: Country) => {
    const kind = currencyKind(c), v = c.indicators.fx_rate, name = c.facts?.currency.join(', ')
    if (!name && !v) return NA
    if (kind === 'usd') return <>{name}<span className="muted small"> · uses the US dollar</span></>
    if (!v) return <>{name}<span className="muted small"> · no official rate</span></>
    return <>{name} · 1 USD = {v.value >= 100 ? Math.round(v.value).toLocaleString('en-US') : v.value.toFixed(v.value < 10 ? 3 : 2)} <span className="muted small">{v.year}</span></>
  }
  const list = (items: string[]) => items.length ? <span className="cmp-list">{items.map((x) => <span key={x}>{x}</span>)}</span> : NA
  const exportsOf = (c: Country) => list((c.exports?.items ?? []).slice(0, 3).map((x) => `${hsShort(x.hs, x.name)} ${x.share.toFixed(0)}%`))
  const partnersOf = (c: Country) => list((ds.trade?.countries[c.iso3]?.top ?? []).slice(0, 3).map((r) => `${nameOf(r.iso3)} ${r.trade_share != null ? `${r.trade_share >= 10 ? r.trade_share.toFixed(0) : r.trade_share.toFixed(1)}%` : ''}`.trim()))
  const energyOf = (c: Country) => {
    const pr = c.energy?.primary
    return pr ? list(Object.entries(pr.shares).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${ENERGY_LABEL[k] ?? k} ${v.toFixed(0)}%`)) : NA
  }
  const milOf = (c: Country) => c.indicators.mil_gdp ? <>{c.indicators.mil_gdp.value.toFixed(1)}% of GDP <span className="muted small">{c.indicators.mil_gdp.year}</span></> : NA

  const hero = (c: Country, s: Scored | null, accent: string) => (
    <div className="cmp-hero-card" style={{ borderTopColor: accent }}>
      <div className="cmp-hero-name" title={c.name}>{shortName(c.name)}</div>
      <div className="cmp-hero-score" style={{ color: accent }}>{s?.overall != null ? s.overall.toFixed(1) : NA}</div>
      <div className="muted">{s?.rank ? rankSentence(rankInfo(s.rank, nRanked)) : 'Not ranked'}</div>
      {c.insufficient && <div className="cmp-note">Limited coverage ({pct(c.coverage)} of indicators): values shown, not ranked</div>}
    </div>
  )
  const swatch = (color: string, dir: '/' | '\\') => <i className="swatch striped" style={stripeSwatch([color], dir)} />

  return (
    <main className="compare" aria-label={`Compare ${A.name} and ${B.name}`}>
      <header className="cmp-top">
        <button type="button" className="link-btn" onClick={p.onBack}>← Back to globe</button>
        <h1 className="cmp-title"><span title={A.name}>{shortName(A.name)}</span> <button type="button" className="cmp-swap" onClick={p.onSwap} aria-label="Swap the two countries" title="Swap">⇄</button> <span title={B.name}>{shortName(B.name)}</span></h1>
        <WeightsControl weights={p.weights} defaults={ds.meta.default_weights} labels={labels} setWeights={p.setWeights} />
      </header>

      <div className="cmp-wrap">
        <section className={`cmp-hero ${stacked ? 'stack' : ''}`}>{hero(A, sA, ACCENT_A)}{hero(B, sB, ACCENT_B)}</section>
        {diff && <p className="cmp-diff">{diff}</p>}
        {diff && drivers && <p className="cmp-drivers muted">{drivers}</p>}

        <section className={`cmp-between ${stacked ? 'stack' : ''}`} aria-label="Between them">
          <div className="cmp-card">
            <h3>Trade</h3>
            <p>{B.name}: {trAB ? `${shareTxt(trAB.share)} of ${A.name}'s goods trade (#${trAB.rank} partner)` : NA}</p>
            <p>{A.name}: {trBA ? `${shareTxt(trBA.share)} of ${B.name}'s goods trade (#${trBA.rank} partner)` : NA}</p>
            <p className="muted small">Source: IMF IMTS{tradeYear ? `, ${tradeYear}` : ''}</p>
          </div>
          <div className="cmp-card">
            <h3>Sanctions and conflict</h3>
            {hostile.length ? hostile.map((h) => <p key={h}>{swatch(/armed conflict/.test(h) ? STRIPE_CONFLICT : STRIPE_SANCTION, '/')} {h}</p>) : <p>None found</p>}
            <p className="muted small">EU Sanctions Map, OFAC, UK; armed conflict: UCDP</p>
          </div>
          <div className="cmp-card">
            <h3>Alliances and treaties</h3>
            {sharedBlocs.length || sharedTreaties.length ? <>
              {sharedBlocs.map((bl) => <p key={bl.id}>{swatch(BLOC_STRIPE[bl.id] ?? STRIPE_OTHER_BLOC, '\\')} {bl.name}</p>)}
              {sharedTreaties.map((t) => <p key={t.id}>{swatch(STRIPE_TREATY, '\\')} {t.title} ({t.article})</p>)}
            </> : <p>No shared alliance</p>}
            <p className="small"><span className="muted">{A.name}:</span> {own(A).join(', ') || 'none tracked'}</p>
            <p className="small"><span className="muted">{B.name}:</span> {own(B).join(', ') || 'none tracked'}</p>
          </div>
        </section>

        <section className="cmp-maps" aria-label="Maps">
          <div className="cmp-map-head">
            <span>{largerSentence(A.name, A.indicators.area_km2?.value, B.name, B.indicators.area_km2?.value) ?? ''}
              {(() => {
                // the sentence uses the cited World Bank surface areas; say so when the drawn shapes disagree by > 10%
                const pa = A.indicators.area_km2?.value, pb = B.indicators.area_km2?.value
                if (!shapes || !pa || !pb) return null
                const pub = Math.max(pa, pb) / Math.min(pa, pb)
                const drawn = pa >= pb ? shapes.a.areaKm2 / shapes.b.areaKm2 : shapes.b.areaKm2 / shapes.a.areaKm2
                return Math.abs(drawn / pub - 1) > 0.1
                  ? <span className="muted small"> (World Bank surface area; the drawn shapes give about {drawn >= 10 ? Math.round(drawn).toLocaleString('en-US') : drawn.toFixed(1)}×)</span> : null
              })()}</span>
            <span className="seg" role="group" aria-label="Map scale">
              <button className={mode === 'true' ? 'on' : ''} onClick={() => setMode('true')}>True scale</button>
              <button className={mode === 'fit' ? 'on' : ''} onClick={() => setMode('fit')}>Fit to frame</button>
            </span>
          </div>
          {shapes ? <MapCanvas A={A} B={B} sa={shapes.a} sb={shapes.b} mode={mode} W={W} stacked={stacked} ds={ds} /> : <div className="cmp-loading">Loading maps…</div>}
          <p className="muted small cmp-map-notes">
            Equal-area projection centred on each country, north up{mode === 'true' ? ', one shared scale' : '; fit to frame: sizes not comparable'}.
            Regions: Natural Earth admin-1; dots: capital and the two largest cities; dotted areas: disputed (UN borders unchanged).
            {shapes && [shapes.a, shapes.b].filter((s) => s.outlying).map((s) => ` ${nameOf(s.iso3)}: outlying territories not shown.`).join('')}
            {shapes && [shapes.a, shapes.b].filter((s) => !s.hasRegions).map((s) => ` ${nameOf(s.iso3)}: regional boundaries not available.`).join('')}
          </p>
        </section>

        <section className="cmp-rows" aria-label="Comparison table">
          <div className="cmp-head a" style={{ color: ACCENT_A }}>{A.name}</div><div /><div className="cmp-head b" style={{ color: ACCENT_B }}>{B.name}</div>
          {group('Risk pillars')}
          {ds.meta.pillars.map((q) => (
            <Fragment key={q}>
              {row(`p-${q}`, (
                <button type="button" className="cmp-drill" aria-expanded={!!open[q]} onClick={() => toggle(q)}>
                  <span className="cmp-caret">{open[q] ? '▾' : '▸'}</span> {labels[q] ?? q}
                </button>
              ), bar(A.pillars[q], 'a'), bar(B.pillars[q], 'b'))}
              {open[q] && <div className="cmp-drill-body">{drill(q)}</div>}
            </Fragment>
          ))}
          {group('People and size')}
          {indRow('population')}{indRow('area_km2')}{indRow('pop_density')}{indRow('urban_population')}{indRow('life_expectancy')}{indRow('hdi', 'HDI')}
          {group('Economy')}
          {indRow('gdp_usd')}{indRow('gdp_per_capita')}{indRow('gov_debt', 'Gov. debt, % GDP')}{indRow('unemployment')}{indRow('gdp_volatility', 'Growth volatility')}
          {row('mil', 'Military spending', milOf(A), milOf(B))}
          {group('Currency and trade')}
          {row('cur', 'Currency and exchange rate', currency(A), currency(B))}
          {row('exp', 'Top exports', exportsOf(A), exportsOf(B))}
          {row('par', 'Top partners', partnersOf(A), partnersOf(B))}
          {group('Energy')}
          {row('mix', 'Energy mix (primary)', energyOf(A), energyOf(B))}
          {indRow('energy_imports', 'Energy imports')}
        </section>
        <p className="muted small cmp-foot">Pillars: 0 = least risky, 100 = most risky. Bold underlined = the better value, marked only where better is defined
          (lower for risk-type values; higher for HDI, GDP per capita, life expectancy).</p>
      </div>
    </main>
  )
}
