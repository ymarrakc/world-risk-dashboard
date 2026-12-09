import type { CSSProperties, ReactNode } from 'react'
import { RELATION_NONE, RELATION_RELATED, RELATION_SELF } from '../colors'
import type { RelationView } from '../relations'
import type { StripeLegendRow } from '../relstripes'
import type { Country, RelationsFile } from '../types'
import { useSessionOpen } from '../ui'
import Info from './Info'

interface Props {
  country: Country
  legend: { rows: StripeLegendRow[]; more: number }
  /** number of UN Security Council regimes concerning the country (no single country to stripe) */
  unRegimes: number
  relations: RelationsFile
  children?: ReactNode
}

/** A small striped swatch: "/" for hostile ties, "\\" for cooperative ones. */
export function stripeSwatch(colors: string[], dir: '/' | '\\'): CSSProperties {
  const angle = dir === '/' ? 45 : -45
  const stops = colors.flatMap((c, i) => [`${c} ${i * 6}px`, `${c} ${i * 6 + 2.5}px`, `${RELATION_RELATED} ${i * 6 + 2.5}px`, `${RELATION_RELATED} ${(i + 1) * 6}px`])
  return { background: `repeating-linear-gradient(${angle}deg, ${stops.join(', ')})` }
}

/** Countries per (type, direction), counting every relation a country has (not only the one
 *  that sets its color), so e.g. an arms embargo is counted even where a sanction outranks it. */
export function relationCounts(view: RelationView): Map<string, number> {
  const out = new Map<string, number>()
  view.byCountry.forEach((c) => {
    const keys = new Set(c.items.map((i) => `${i.r.type}:${i.dir}`))
    keys.forEach((k) => out.set(k, (out.get(k) ?? 0) + 1))
  })
  return out
}

export interface Parties { names: string[]; sources: string[]; asOf: string | null }

/** Who is behind each (type, direction): countries by name, bloc members grouped under the bloc
 *  ("European Union (27)"), plus the datasets and latest as-of date. */
export function relationParties(view: RelationView, kind: string, dir: string, nameOf: (c: string) => string,
  blocSize: (b: string) => number): Parties {
  const names = new Set<string>(), sources = new Set<string>()
  let asOf: string | null = null
  view.byCountry.forEach((c, iso) => {
    for (const i of c.items) {
      if (i.r.type !== kind || i.dir !== dir) continue
      names.add(i.via ? `${nameOf(i.via)} (${blocSize(i.via)})` : nameOf(iso))
      sources.add(i.r.source)
      if (!asOf || i.r.as_of > asOf) asOf = i.r.as_of
    }
  })
  return { names: [...names].sort(), sources: [...sources].sort(), asOf }
}

/** Stage 1.4: dynamic legend for the focused Relations view: the hostile rows present plus the focused country's
 *  alliances, as striped swatches, at most five rows; collapsed by default. */
export default function RelationsLegend({ country, legend, unRegimes, relations, children }: Props) {
  const [open, setOpen] = useSessionOpen('relations')
  const name = country.name
  const asOf = [...new Set(relations.relations.map((r) => r.as_of))].sort().pop()
  return (
    <div className="legend compact rel-legend" aria-label="Relations legend">
      <button type="button" className="coll-head legend-line" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="acc-caret">{open ? '▾' : '▸'}</span>
        <span className="legend-title">Relations with {name}</span>
        <span className="rel-key">{legend.rows.map((r) => <i key={r.key} className="swatch striped" title={r.label} style={stripeSwatch(r.colors, r.dir)} />)}</span>
      </button>
      {children}
      {open && <>
        {legend.rows.length ? legend.rows.map((r) => (
          <div key={r.key} className="legend-sub stripe-row"><i className="swatch striped" style={stripeSwatch(r.colors, r.dir)} /> {r.label}</div>
        )) : <div className="legend-note">No ties recorded for {name} in the tracked datasets.</div>}
        {legend.more > 0 && <div className="legend-note">+{legend.more} more (see the country tooltips)</div>}
        <div className="legend-specials">
          <span><i className="swatch" style={{ background: RELATION_SELF }} /> {name}</span>
          <span><i className="swatch" style={{ background: RELATION_NONE }} /> none recorded</span>
        </div>
        <div className="legend-note">&quot;/&quot; = sanctions, arms embargo or armed conflict · &quot;\&quot; = shared alliance or defence treaty (up to three alternating colors). Small countries show a solid tint.</div>
        {unRegimes > 0 && <div className="hint">UN Security Council sanctions concerning {name}: {unRegimes} regime{unRegimes > 1 ? 's' : ''} (not tied to one country).</div>}
        <div className="hint">
          Sources: UCDP GED, EU Sanctions Map, US OFAC, UK government; alliance member lists; treaty texts{asOf ? `; as of ${asOf}` : ''}.{' '}
          <Info label="relations view" sourceId="relations"><p>Facts as published by each source: who imposed what on whom, never a judgment. Armed conflict = UCDP state-based conflict in its latest year with governments on both sides, named as UCDP names it.</p>
            <p>Alliance stripes mark full members of the blocs {name} belongs to (G7 and G20 are not striped). A defence treaty partner is striped only when no bloc is shared. WTO trade disputes are routine between allies too, so they never mark the map; they are listed on the Geopolitics tab.</p></Info>
        </div>
      </>}
    </div>
  )
}
