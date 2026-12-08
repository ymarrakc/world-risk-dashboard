// Phase 5: color every country by its relation to the selected one (replaces the arcs).
// Facts only, from the cited datasets: UCDP (interstate armed conflict), EU Sanctions Map /
// OFAC / UK (sanctions, UN + EU arms embargoes), WTO (trade disputes).
import type { Relation, RelationsFile, RelationType } from './types'

/** Highest first: a country with several relations is colored by the most severe one.
 *  WTO trade disputes are NOT a hostile relation (allies litigate too, e.g. France–UK); they are
 *  listed as neutral information on the Geopolitics tab and never color the map. */
export const RELATION_PRIORITY: RelationType[] = ['armed_conflict', 'sanction', 'embargo']
export const NEUTRAL_TYPES: RelationType[] = ['trade_dispute']

/** by = the selected country (or its bloc) imposes / brings it; on = imposed on / brought against it. */
export type RelDir = 'by' | 'on' | 'both' | 'mutual'

export interface CountryRelation {
  kind: RelationType
  dir: RelDir
  items: { r: Relation; dir: RelDir; via: string | null }[]
}

export interface RelationView {
  byCountry: Map<string, CountryRelation>
  /** UN Security Council regimes concerning the selected country (no single country to color) */
  unRegimes: Relation[]
}

export function relationView(selected: string, rel: RelationsFile | null): RelationView {
  const byCountry = new Map<string, CountryRelation>()
  const unRegimes: Relation[] = []
  if (!rel) return { byCountry, unRegimes }
  const expand = (code: string): string[] => (rel.blocs[code] ? rel.blocs[code].members : [code])

  const add = (iso: string, r: Relation, dir: RelDir, via: string | null) => {
    if (iso === selected) return
    const cur = byCountry.get(iso)
    const item = { r, dir, via }
    if (!cur) { byCountry.set(iso, { kind: r.type, dir, items: [item] }); return }
    cur.items.push(item)
    const pNew = RELATION_PRIORITY.indexOf(r.type), pCur = RELATION_PRIORITY.indexOf(cur.kind)
    if (pNew < pCur) { cur.kind = r.type; cur.dir = dir; return }
    if (pNew === pCur && cur.dir !== dir && dir !== 'mutual') cur.dir = 'both'
  }

  for (const r of rel.relations) {
    if (r.status !== 'active' || NEUTRAL_TYPES.includes(r.type)) continue
    if (r.from === 'UN') {
      if (r.to === selected && r.type === 'sanction') unRegimes.push(r)
      continue
    }
    const srcs = expand(r.from), dsts = expand(r.to)
    const selIsSrc = srcs.includes(selected), selIsDst = dsts.includes(selected)
    if (!selIsSrc && !selIsDst) continue
    if (r.type === 'armed_conflict') {
      for (const x of selIsSrc ? dsts : srcs) add(x, r, 'mutual', null)
      continue
    }
    if (selIsSrc) for (const x of dsts) add(x, r, 'by', r.from !== selected ? r.from : null)
    if (selIsDst) for (const x of srcs) add(x, r, 'on', r.from in rel.blocs ? r.from : null)
  }
  return { byCountry, unRegimes }
}

export const KIND_LABEL: Record<RelationType, string> = {
  armed_conflict: 'Armed conflict (interstate)',
  sanction: 'Sanctions',
  embargo: 'Arms embargo',
  trade_dispute: 'WTO trade dispute',
}

/** Legend wording for each direction, per kind. */
export function dirLabel(kind: RelationType, dir: RelDir, name: string): string {
  if (kind === 'armed_conflict') return `in conflict with ${name}`
  if (kind === 'trade_dispute') return dir === 'by' ? `dispute brought by ${name}` : dir === 'on' ? `dispute brought against ${name}` : 'disputes both ways'
  if (dir === 'by') return `imposed by ${name}`
  if (dir === 'on') return `imposed on ${name}`
  return 'both directions'
}
