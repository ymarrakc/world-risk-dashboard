// Alliance highlight (fix pass, step 2): pure helpers, unit-tested.
import type { Bloc } from './types'

export const ALLIANCE_GROUPS: { label: string; ids: string[] }[] = [
  { label: 'Military', ids: ['NATO', 'CSTO', 'SCO'] },
  { label: 'Economic and trade', ids: ['EU', 'G7', 'G20', 'BRICS', 'ASEAN', 'EAEU', 'AU'] },
  { label: 'Political and regional', ids: ['Arab League', 'GCC'] },
  { label: 'Energy', ids: ['OPEC', 'OPEC+'] },
]

/** Groups for the dropdown: only blocs present in the data; anything new goes to "Other". */
export function groupedBlocs(blocs: Bloc[]): { label: string; blocs: Bloc[] }[] {
  const by = new Map(blocs.map((b) => [b.id, b]))
  const used = new Set<string>()
  const out = ALLIANCE_GROUPS.map((g) => ({ label: g.label, blocs: g.ids.flatMap((id) => (by.has(id) ? (used.add(id), [by.get(id)!]) : [])) }))
  const other = blocs.filter((b) => !used.has(b.id))
  if (other.length) out.push({ label: 'Other', blocs: other })
  return out.filter((g) => g.blocs.length)
}

export const fullMembers = (b: Bloc) => b.members.filter((m) => m.status === 'member')
export const otherMembers = (b: Bloc) => b.members.filter((m) => m.status !== 'member')

/** "SCO (10 + 16 partners/observers)" */
export function blocLabel(b: Bloc): string {
  const f = fullMembers(b).length, o = otherMembers(b).length
  return `${b.name} (${f}${o ? ` + ${o} other` : ''})`
}

export const ALLIANCE_MEMBER = '#3fb6ff'
export const ALLIANCE_OTHER = '#a8dcff'
export const ALLIANCE_REST = '#232a35'

/** iso3 -> 'member' | 'other' for the highlighted bloc. */
export function allianceStatus(b: Bloc | null): Map<string, 'member' | 'other'> {
  const m = new Map<string, 'member' | 'other'>()
  for (const x of b?.members ?? []) m.set(x.iso3, x.status === 'member' ? 'member' : 'other')
  return m
}

/** Color override while an alliance is selected (works over any coloring mode). */
export function allianceColor(status: 'member' | 'other' | undefined): string {
  return status === 'member' ? ALLIANCE_MEMBER : status === 'other' ? ALLIANCE_OTHER : ALLIANCE_REST
}

/** Display wording for a membership status ("disputed" is shown as "membership unclear"). */
export function statusLabel(status: string): string {
  return status === 'disputed' ? 'membership unclear' : status.replace(/_/g, ' ')
}
