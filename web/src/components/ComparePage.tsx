// Stage 4: compare two countries side by side (#/compare/AAA/BBB). No globe; only the pillar weights.
import { useEffect, useMemo, useState } from 'react'
import {
  buildShape, MIN_VISIBLE_PX, pathFor, pointFor, scaleBarKm, scales, sizeSentence, type MapShape, type ScaleMode,
} from '../compare'
import { admin1Loader } from '../data'
import { fmtValue, pct } from '../format'
import { hsShort } from '../hsShort'
import { currencyKind, fxChange } from '../profile'
import { relationView } from '../relations'
import { relationStripes } from '../relstripes'
import { normalizeWeights, PILLARS, scoreAll, type Scored } from '../score'
import { rankInfo, rankSentence } from '../stats'
import { alliesOf, tradePhraseFor } from '../trade'
import type { Admin1File, Country, Dataset, IndicatorDef, PillarId, Weights } from '../types'
import { GRID_FACTS, GRID_SHORT } from './CountryPanel'
import Info from './Info'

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
  width?: number
}

/** Which side is better for a key number (only where "better" is well defined). */
export const BETTER: Record<string, 'higher' | 'lower'> = { gdp_per_capita: 'higher', gov_debt: 'lower', life_expectancy: 'higher', unemployment: 'lower' }
export function betterSide(id: string, va: number | null | undefined, vb: number | null | undefined): 'a' | 'b' | null {
  const dir = BETTER[id]
  if (!dir || va == null || vb == null || va === vb) return null
  return (dir === 'higher') === (va > vb) ? 'a' : 'b'
}

const MAP_H = 300

function CompareMap({ shape, k, w, inset, label }: { shape: MapShape; k: number; w: number; inset: boolean; label: string }) {
  // the smaller country in a > 40× pair: drawn at a visible minimum size, with a magnified inset
  const span = Math.max(shape.box.x1 - shape.box.x0, shape.box.y1 - shape.box.y0) * k
  const kk = inset && span < MIN_VISIBLE_PX ? MIN_VISIBLE_PX / Math.max(1, Math.max(shape.box.x1 - shape.box.x0, shape.box.y1 - shape.box.y0)) : k
  const fitK = Math.min((w * 0.36) / Math.max(1, shape.box.x1 - shape.box.x0), (MAP_H * 0.36) / Math.max(1, shape.box.y1 - shape.box.y0))
  const draw = (kx: number, ww: number, hh: number) => (
    <>
      {shape.regions.map((r, i) => (
        <path key={i} d={pathFor(r.rings, shape.box, kx, ww, hh)} className="cmp-region"><title>{r.name}</title></path>
      ))}
      {shape.cities.map((c) => {
        const [x, y] = pointFor(c.xy, shape.box, kx, ww, hh)
        return <circle key={c.name} cx={x} cy={y} r={c.capital ? 3.2 : 2.4} className={c.capital ? 'cmp-capital' : 'cmp-city'}><title>{c.name}{c.capital ? ' (capital)' : ''}</title></circle>
      })}
    </>
  )
  return (
    <svg className="cmp-map" width={w} height={MAP_H} viewBox={`0 0 ${w} ${MAP_H}`} role="img" aria-label={`${label}: map`}>
      {draw(kk, w, MAP_H)}
      {inset && span < MIN_VISIBLE_PX && (
        <g transform={`translate(${w - w * 0.4 - 6},6)`}>
          <rect width={w * 0.4} height={MAP_H * 0.4} className="cmp-inset" />
          <g>{draw(fitK, w * 0.4, MAP_H * 0.4)}</g>
          <text x={6} y={MAP_H * 0.4 - 6} className="cmp-inset-label">magnified, not to scale</text>
        </g>
      )}
    </svg>
  )
}

function Bar({ v, side }: { v: number | null; side: 'a' | 'b' }) {
  return <span className={`cmp-bar ${side}`}>{v != null && <i style={{ width: `${Math.max(1.5, v)}%` }} />}</span>
}

export default function ComparePage(p: Props) {
  const { ds, a, b } = p
  const byIso = useMemo(() => new Map(ds.countries.map((c) => [c.iso3, c])), [ds.countries])
  const A = byIso.get(a)!, B = byIso.get(b)!
  const [mode, setMode] = useState<ScaleMode>('true')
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
  const colW = Math.max(300, Math.min(600, Math.floor(((p.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1440)) - 72) / 2)))
  const k = shapes ? scales(shapes.a, shapes.b, mode, colW - 24, MAP_H - 24) : null

  const labels = (ds.meta.pillar_labels ?? {}) as Record<PillarId, string>
  const defaults = ds.meta.default_weights
  const isDefault = PILLARS.every((q) => Math.abs(p.weights[q] - defaults[q]) < 1e-9)
  let norm: Weights | null = null
  try { norm = normalizeWeights(p.weights) } catch { norm = null }
  const nRanked = ds.meta.counts.countries - ds.meta.counts.insufficient
  const atDefault = useMemo(() => scoreAll(ds.countries, defaults), [ds.countries, defaults])

  const defs = new Map([...ds.meta.context_indicators, ...ds.meta.scored_indicators].map((d) => [d.id, d]))
  const grid = GRID_FACTS.map((id) => defs.get(id)).filter((d): d is IndicatorDef => !!d)
  const nameOf = (c: string) => byIso.get(c)?.name ?? ds.relations?.blocs[c]?.name ?? c

  // between them
  const stripesA = useMemo(() => relationStripes(a, relationView(a, ds.relations ?? null), ds.alliances?.blocs ?? [], ds.treaties?.treaties ?? [], nameOf),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [a, ds])
  const tie = stripesA.get(b)
  const shared = alliesOf(a, ds.alliances?.blocs ?? [], ds.treaties?.treaties ?? []).blocs.filter((x) => x.members.includes(b)).map((x) => x.bloc.name)
  const treaty = (ds.treaties?.treaties ?? []).filter((t) => t.parties.includes(a) && t.parties.includes(b))
  const tradeAB = tradePhraseFor(a, A.name, b, ds.trade), tradeBA = tradePhraseFor(b, B.name, a, ds.trade)
  const ties = [...(tie?.hostileText ?? []), ...shared.map((s) => `both full members of ${s}`), ...treaty.map((t) => `${t.title} (${t.article})`),
    ...(tradeAB ? [`${B.name}: ${tradeAB}`] : []), ...(tradeBA ? [`${A.name}: ${tradeBA}`] : [])]

  const score = (c: Country) => p.scored.get(c.iso3)
  const scoreCell = (c: Country) => {
    const s = score(c)
    if (c.insufficient || s?.overall == null) return <><b>–</b> <span className="badge warn">coverage {pct(c.coverage)}</span><div className="muted small">Insufficient data: not ranked</div></>
    const d = (s.overall ?? 0) - (atDefault.get(c.iso3)?.overall ?? 0)
    return <><b className="cmp-score">{s.overall.toFixed(1)}</b>{!isDefault && Math.abs(d) >= 0.05 && <span className="cmp-delta" title="change vs the default weights">{d > 0 ? '▲' : '▼'}{Math.abs(d).toFixed(1)} vs default</span>}
      <div className="muted small">{s.rank ? rankSentence(rankInfo(s.rank, nRanked)) : ''}</div></>
  }
  const fact = (c: Country, d: IndicatorDef, side: 'a' | 'b', better: 'a' | 'b' | null) => {
    const v = c.indicators[d.id]
    return <span className={better === side ? 'cmp-better' : ''}>{v ? fmtValue(v.value, d.unit) : '–'}{v && <span className="muted small"> {v.year}</span>}{better === side && <span className="sr-only"> (better)</span>}</span>
  }
  const currency = (c: Country) => {
    const kind = currencyKind(c), v = c.indicators.fx_rate, name = c.facts?.currency.join(', ') || '–'
    if (kind === 'usd') return <>{name} <span className="muted">· uses the US dollar</span></>
    if (!v) return <>{name}</>
    const y1 = fxChange(c.history.fx_rate, 1)
    return <>{name} · 1 USD = {v.value >= 100 ? Math.round(v.value).toLocaleString('en-US') : v.value.toFixed(v.value < 10 ? 3 : 2)}{kind === 'euro' ? <span className="muted"> · euro</span> : y1 ? <span className="muted"> · 1y {y1.pct > 0 ? '+' : ''}{y1.pct.toFixed(0)}%</span> : null}</>
  }
  const exportsTop = (c: Country) => c.exports?.items.length ? c.exports.items.slice(0, 3).map((x) => `${hsShort(x.hs, x.name)} ${x.share.toFixed(0)}%`).join(' · ') : '–'
  const energyTop = (c: Country) => {
    const pr = c.energy?.primary
    if (!pr) return '–'
    return Object.entries(pr.shares).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([s, v]) => `${s.replace('_', ' ')} ${v.toFixed(0)}%`).join(' · ')
  }
  const limited = [A, B].filter((c) => c.insufficient)
  const bar = shapes && k ? scaleBarKm(k.a, colW) : null

  return (
    <main className="compare" aria-label={`Compare ${A.name} and ${B.name}`}>
      <header className="cmp-top">
        <div className="cmp-title">
          <button type="button" className="link-btn" onClick={p.onBack}>← Back to globe</button>
          <h1>{A.name} <button type="button" className="cmp-swap" onClick={p.onSwap} aria-label="Swap the two countries" title="Swap">⇄</button> {B.name}</h1>
        </div>
        <div className="cmp-weights" role="group" aria-label="Pillar weights">
          {PILLARS.map((q) => (
            <label key={q} className="cmp-w">
              <span>{labels[q] ?? q}</span>
              <input type="range" min={0} max={100} step={1} value={Math.round(p.weights[q] * 100)} aria-label={`${labels[q] ?? q} weight`}
                onChange={(e) => p.setWeights({ ...p.weights, [q]: Number(e.target.value) / 100 })} />
              <span className="muted">{norm ? `${Math.round(norm[q] * 100)}%` : '—'}</span>
            </label>
          ))}
          <button type="button" className="link-btn small" onClick={() => p.setWeights({ ...defaults })} disabled={isDefault}>Reset</button>
          <span className={`badge ${isDefault ? '' : 'info'}`}>{isDefault ? 'default weights' : 'custom weights'}</span>
        </div>
      </header>

      <div className="cmp-cols">
        {[A, B].map((c, i) => {
          const side = i ? 'b' : 'a'
          const sh = shapes ? shapes[side] : null
          return (
            <section key={c.iso3} className="cmp-col" style={{ width: colW }}>
              <h2>{c.name} <span className="muted small">{c.iso3}</span> {c.insufficient && <span className="badge warn">limited coverage</span>}</h2>
              <div className="cmp-map-frame" style={{ height: MAP_H }}>
                {sh && k ? <CompareMap shape={sh} k={k[side]} w={colW} inset={k.tiny === side} label={c.name} /> : <div className="cmp-loading">Loading map…</div>}
              </div>
              <div className="cmp-map-notes muted small">
                {fmtValue(c.indicators.area_km2?.value, 'km²')} {c.indicators.area_km2 ? `(${c.indicators.area_km2.year})` : ''}
                {sh && !sh.hasRegions && <> · regional boundaries not available</>}
                {sh?.outlying && <> · overseas territories and outlying parts not shown</>}
              </div>
            </section>
          )
        })}
      </div>
      <div className="cmp-scale">
        {bar && k && <span className="cmp-scalebar"><i style={{ width: bar * k.a }} /> {bar.toLocaleString('en-US')} km{mode === 'fit' ? ' (left map)' : ''}</span>}
        <span>{sizeSentence(A.name, A.indicators.area_km2?.value, B.name, B.indicators.area_km2?.value)}</span>
        <span className="seg" role="group" aria-label="Map scale">
          <button className={mode === 'true' ? 'on' : ''} onClick={() => setMode('true')}>True scale</button>
          <button className={mode === 'fit' ? 'on' : ''} onClick={() => setMode('fit')}>Fit to frame</button>
        </span>
        <Info label="compare maps" sourceId="regions"><p>Each map uses an equal-area projection (Lambert azimuthal) centred on the country, north up.
          In &quot;True scale&quot; both share one km-per-pixel, so their relative size is true; &quot;Fit to frame&quot; fills each frame.
          Only the main landmass is drawn. Regions: Natural Earth admin-1; dots: the capital and the three largest cities.</p></Info>
      </div>
      {limited.length > 0 && <p className="callout">Limited coverage: {limited.map((c) => `${c.name} (${pct(c.coverage)})`).join(', ')}. Missing values show &quot;–&quot;; the overall score is not shown below 80% coverage.</p>}

      <table className="cmp-table">
        <thead><tr><th /><th>{A.name}</th><th>{B.name}</th></tr></thead>
        <tbody>
          <tr className="cmp-head-row"><th>Overall risk score</th><td>{scoreCell(A)}</td><td>{scoreCell(B)}</td></tr>
          {ds.meta.pillars.map((q) => (
            <tr key={q}><th>{labels[q] ?? q}</th>
              <td className="cmp-mirror a"><span>{A.pillars[q] == null ? '–' : A.pillars[q]!.toFixed(0)}</span><Bar v={A.pillars[q]} side="a" /></td>
              <td className="cmp-mirror b"><Bar v={B.pillars[q]} side="b" /><span>{B.pillars[q] == null ? '–' : B.pillars[q]!.toFixed(0)}</span></td></tr>
          ))}
          {grid.map((d) => {
            const better = betterSide(d.id, A.indicators[d.id]?.value, B.indicators[d.id]?.value)
            return <tr key={d.id}><th>{GRID_SHORT[d.id] ?? d.short ?? d.label}</th><td>{fact(A, d, 'a', better)}</td><td>{fact(B, d, 'b', better)}</td></tr>
          })}
          <tr><th>Currency</th><td>{currency(A)}</td><td>{currency(B)}</td></tr>
          <tr><th>Top 3 exports</th><td>{exportsTop(A)}</td><td>{exportsTop(B)}</td></tr>
          <tr><th>Top 3 energy sources</th><td>{energyTop(A)}</td><td>{energyTop(B)}</td></tr>
        </tbody>
      </table>
      <p className="muted small">Pillars: 0 = least risky, 100 = most risky. Marked values (●) are the better side, shown only where better is well defined (GDP per capita, government debt, life expectancy, unemployment).</p>

      <section className="cmp-between" aria-label="Between them">
        <h2>Between them</h2>
        {ties.length ? <ul>{ties.map((t) => <li key={t}>{t}</li>)}</ul> : <p className="muted">No recorded ties in the tracked datasets.</p>}
        <p className="muted small">Sanctions and embargoes: EU Sanctions Map, OFAC, UK; armed conflict: UCDP; alliances: member lists; treaties: tracked texts; trade: IMF IMTS.</p>
      </section>
    </main>
  )
}
