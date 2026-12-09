// Stage 1.4: relation stripes for the focused Relations view (pure, unit-tested).
// Hostile ties draw "/" stripes (orange = sanctions or arms embargo, red = interstate armed conflict);
// cooperative ties draw "\" stripes, one fixed color per alliance the focused country belongs to.
// No arcs and no connecting lines: every stripe lies inside the related country's own polygon.
import type { RelationView } from './relations'
import type { Bloc, Treaty } from './types'

export const STRIPE_SANCTION = '#E69F00' // Okabe-Ito orange
export const STRIPE_CONFLICT = '#FF4D4D'
/** Fixed alliance colors (Okabe-Ito based). Validated with the dataviz palette checker against the relations
 *  fill for every set that can appear in one country's view; a hue is reused only between groups that never
 *  appear together (EU / treaty, SCO ≈ AU). */
export const BLOC_STRIPE: Record<string, string> = {
  NATO: '#56B4E9', EU: '#8E7CFF', BRICS: '#F0E442', SCO: '#21B58F', ASEAN: '#E58FDB', AU: '#4CC38A', 'Arab League': '#7FD4FF',
}
export const STRIPE_OTHER_BLOC = '#EDEDED' // pale: any other shared bloc
export const STRIPE_TREATY = '#8E7CFF'     // bilateral defence treaty, no shared bloc
export const SKIP_BLOCS = new Set(['G7', 'G20'])
export const MAX_COOP_COLORS = 3

export interface StripeInfo {
  hostile: 'conflict' | 'sanction' | null
  /** colors of the "\" stripes, alternating (at most three) */
  coop: string[]
  /** shared bloc names, colored ones first (tooltip) */
  shared: string[]
  treaty: boolean
  /** "EU sanctions measures (4, incl. arms embargo)" etc. */
  hostileText: string[]
}

const SENDER_SHORT: Record<string, string> = { EU: 'EU', USA: 'US', GBR: 'UK', UN: 'UN' }

/** Blocs where the selected country is a full member (G7/G20 skipped), in fixed order. */
export function focusBlocs(selected: string, blocs: Bloc[]): Bloc[] {
  const order = Object.keys(BLOC_STRIPE)
  return blocs
    .filter((b) => !SKIP_BLOCS.has(b.id) && b.members.some((m) => m.iso3 === selected && m.status === 'member'))
    .sort((a, b) => (order.includes(a.id) ? order.indexOf(a.id) : 99) - (order.includes(b.id) ? order.indexOf(b.id) : 99))
}

export function relationStripes(selected: string, view: RelationView | null, blocs: Bloc[], treaties: Treaty[],
  nameOf: (c: string) => string): Map<string, StripeInfo> {
  const out = new Map<string, StripeInfo>()
  const get = (iso: string) => {
    let s = out.get(iso)
    if (!s) { s = { hostile: null, coop: [], shared: [], treaty: false, hostileText: [] }; out.set(iso, s) }
    return s
  }
  // cooperative: shared full membership
  for (const b of focusBlocs(selected, blocs)) {
    for (const m of b.members) {
      if (m.iso3 === selected || m.status !== 'member') continue
      const s = get(m.iso3)
      s.shared.push(b.id)
      const col = BLOC_STRIPE[b.id] ?? STRIPE_OTHER_BLOC
      if (!s.coop.includes(col)) s.coop.push(col)
    }
  }
  for (const t of treaties) {
    if (!t.parties.includes(selected)) continue
    for (const p of t.parties) if (p !== selected) get(p).treaty = true
  }
  out.forEach((s) => {
    // pale "other" always last; then cap at three colors
    s.coop = [...s.coop.filter((c) => c !== STRIPE_OTHER_BLOC), ...s.coop.filter((c) => c === STRIPE_OTHER_BLOC)].slice(0, MAX_COOP_COLORS)
    if (!s.coop.length && s.treaty) s.coop = [STRIPE_TREATY]
  })
  // hostile: from the relations view (UCDP armed conflict; sanctions and arms embargoes merged)
  view?.byCountry.forEach((r, iso) => {
    const s = get(iso)
    const groups = new Map<string, { n: number; embargo: boolean; sanction: boolean; on: boolean }>()
    for (const { r: x, dir, via } of r.items) {
      if (x.type === 'armed_conflict') { s.hostile = 'conflict'; continue }
      if (x.type !== 'sanction' && x.type !== 'embargo') continue
      if (s.hostile !== 'conflict') s.hostile = 'sanction'
      const sender = via ?? (dir === 'on' ? iso : selected)
      const key = `${sender}:${dir === 'on' ? 'on' : 'by'}`
      const g = groups.get(key) ?? { n: 0, embargo: false, sanction: false, on: dir === 'on' }
      g.n += 1
      if (x.type === 'embargo') g.embargo = true; else g.sanction = true
      groups.set(key, g)
    }
    if (r.items.some((i) => i.r.type === 'armed_conflict')) s.hostileText.push('armed conflict (UCDP)')
    groups.forEach((g, key) => {
      const sender = key.split(':')[0]
      const who = SENDER_SHORT[sender] ?? nameOf(sender)
      const what = g.sanction ? `sanctions measures (${g.n}${g.embargo ? ', incl. arms embargo' : ''})` : 'arms embargo'
      s.hostileText.push(`${who} ${what}${g.on ? ` on ${nameOf(selected)}` : ''}`)
    })
  })
  for (const [iso, s] of out) if (!s.hostile && !s.coop.length) out.delete(iso)
  return out
}

/** One-line tooltip: "Germany · EU, NATO · treaty partner" or "China · EU sanctions measures (4)"; `trade` (Stage 3)
 *  goes right after the name: "China · 9.2% of France's imports (#2) · EU sanctions measures (4)". */
export function stripeTooltip(name: string, s: StripeInfo | undefined, trade?: string | null): string {
  const parts = [name]
  if (trade) parts.push(trade)
  if (!s) return parts.join(' · ')
  if (s.shared.length) parts.push(s.shared.join(', '))
  if (s.treaty) parts.push('treaty partner')
  parts.push(...s.hostileText)
  return parts.join(' · ')
}

/** Legend rows for the focused country: hostile rows present first, then its alliances; at most five. */
export interface StripeLegendRow { key: string; label: string; colors: string[]; dir: '/' | '\\' }
export function stripeLegend(selected: string, stripes: Map<string, StripeInfo>, blocs: Bloc[]): { rows: StripeLegendRow[]; more: number } {
  const rows: StripeLegendRow[] = []
  const vals = [...stripes.values()]
  if (vals.some((s) => s.hostile === 'conflict')) rows.push({ key: 'conflict', label: 'Armed conflict (UCDP)', colors: [STRIPE_CONFLICT], dir: '/' })
  if (vals.some((s) => s.hostile === 'sanction')) rows.push({ key: 'sanction', label: 'Sanctions or arms embargo', colors: [STRIPE_SANCTION], dir: '/' })
  const fb = focusBlocs(selected, blocs)
  for (const b of fb.filter((x) => BLOC_STRIPE[x.id])) rows.push({ key: b.id, label: b.name, colors: [BLOC_STRIPE[b.id]], dir: '\\' })
  const others = fb.filter((x) => !BLOC_STRIPE[x.id])
  if (others.length) rows.push({ key: 'other', label: `Other shared bloc (${others.map((x) => x.name).join(', ')})`, colors: [STRIPE_OTHER_BLOC], dir: '\\' })
  if (vals.some((s) => s.coop[0] === STRIPE_TREATY && !s.shared.length)) rows.push({ key: 'treaty', label: 'Defence treaty partner', colors: [STRIPE_TREATY], dir: '\\' })
  return { rows: rows.slice(0, 5), more: Math.max(0, rows.length - 5) }
}
