import { RELATION_COLORS, RELATION_NONE, RELATION_SELF, relationShade } from '../colors'
import { dirLabel, KIND_LABEL, RELATION_PRIORITY, type RelationView } from '../relations'
import type { ReactNode } from 'react'
import type { Country, RelationsFile } from '../types'
import { useSessionOpen } from '../ui'
import Info from './Info'

interface Props {
  country: Country
  view: RelationView
  relations: RelationsFile
  nameOf: (code: string) => string
  children?: ReactNode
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

/** Compact legend for the relations view: one row per type, full color = by, darker = on. */
export default function RelationsLegend({ country, view, relations, nameOf, children }: Props) {
  const [open, setOpen] = useSessionOpen('relations')
  const blocSize = (b: string) => relations.blocs[b]?.members.length ?? 0
  const who = (k: string, d: string) => {
    const p = relationParties(view, k, d, nameOf, blocSize)
    if (!p.names.length) return null
    const shown = p.names.slice(0, 5).join(', ') + (p.names.length > 5 ? ` +${p.names.length - 5} more` : '')
    const lead = d === 'mutual' ? 'with:' : d === 'by' ? 'to:' : 'from:'
    return (
      <div key={k + d} className="rel-who" title={`${p.names.join(', ')}\nSource: ${p.sources.join('; ')}${p.asOf ? `, as of ${p.asOf}` : ''}`}>
        <span className="muted">{lead}</span> {shown} <span className="muted">· {p.sources.map((x) => x.replace(/ \(.*\)$/, '')).join('; ')}{p.asOf ? `, ${p.asOf}` : ''}</span>
      </div>
    )
  }
  const counts = relationCounts(view)
  const n = (k: string, d: string) => counts.get(`${k}:${d}`) ?? 0
  const name = country.name
  const short = name.length > 14 ? country.iso3 : name
  const asOf = [...new Set(relations.relations.map((r) => r.as_of))].sort().pop()
  return (
    <div className="legend compact rel-legend" aria-label="Relations legend">
      <button type="button" className="coll-head legend-line" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="acc-caret">{open ? '▾' : '▸'}</span>
        <span className="legend-title">Relations with {name}</span>
        <span className="rel-key">{RELATION_PRIORITY.map((k) => <i key={k} className="swatch" title={KIND_LABEL[k]} style={{ background: RELATION_COLORS[k] }} />)}</span>
      </button>
      {children}
      {open && <>
      <div className="legend-note">Countries colored by their tie to {name} in the cited datasets. Counts include every tie; the color shows the most severe.</div>
      <div className="rel-row rel-head"><span /><span title={`imposed or brought by ${name}`}>by {short}</span><span title={`imposed on or brought against ${name}`}>on {short}</span></div>
      {RELATION_PRIORITY.map((k) => {
        const cell = (d: 'by' | 'on' | 'mutual') => {
          const count = n(k, d)
          return (
            <span key={d} className={`rel-dir ${count ? '' : 'empty'}`} title={dirLabel(k, d, name)}>
              <i className="swatch" style={{ background: relationShade(k, d) }} />{count}{d === 'mutual' ? ` countr${count === 1 ? 'y' : 'ies'} (mutual)` : ''}
            </span>
          )
        }
        return (
          <div key={k}>
            <div className={`rel-row ${k === 'armed_conflict' ? 'wide' : ''}`}>
              <span className="rel-kind">{KIND_LABEL[k]}</span>
              {k === 'armed_conflict' ? cell('mutual') : <>{cell('by')}{cell('on')}</>}
            </div>
            {k === 'armed_conflict' ? who(k, 'mutual') : <>{who(k, 'by')}{who(k, 'on')}</>}
          </div>
        )
      })}
      <div className="legend-specials">
        <span><i className="swatch" style={{ background: RELATION_SELF }} /> {name}</span>
        <span><i className="swatch" style={{ background: RELATION_NONE }} /> none recorded</span>
        <span><i className="swatch" style={{ background: RELATION_COLORS.sanction }} /><i className="swatch" style={{ background: relationShade('sanction', 'on') }} /> full = by, darker = on</span>
      </div>
      {view.unRegimes.length > 0 && (
        <div className="hint">UN Security Council sanctions concerning {name}: {view.unRegimes.length} regime{view.unRegimes.length > 1 ? 's' : ''} (not tied to one country).</div>
      )}
      <div className="hint">
        Sources: UCDP GED, EU Sanctions Map, US OFAC, UK government{asOf ? `; as of ${asOf}` : ''}. WTO trade disputes are not shown as hostility; they are listed on the Geopolitics tab.{' '}
        <Info label="relations view" sourceId="relations"><p>Facts as published by each source: who imposed what on whom, never a judgment. Armed conflict = UCDP state-based conflict in its latest year with governments on both sides, named as UCDP names it.</p>
          <p>EU measures count for every EU member. WTO trade disputes are routine between allies too, so they never color the map. Details: Geopolitics tab.</p></Info>
      </div>
      </>}
    </div>
  )
}
