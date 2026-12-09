// Stage 3: trade-share fill for the focused Relations view and the Geopolitics-tab lists (pure, unit-tested).
import type { Bloc, Treaty, TradePartner, TradePartnersFile } from './types'
import { SKIP_BLOCS } from './relstripes'

/** One sequential teal ramp (validated: monotone lightness, visible steps, clears the dark surface). */
export const TRADE_RAMP = ['#2d5955', '#2f716b', '#33877f', '#3a9c93', '#4cb1a5', '#6dc6b8', '#9edccd']
/** % of the focused country's goods trade (exports + imports): <0.1, 0.1–0.5, 0.5–1, 1–2, 2–5, 5–10, ≥10 */
export const TRADE_BREAKS = [0.1, 0.5, 1, 2, 5, 10]
export const TRADE_NONE = '#3a4252' // no data (grey, same as "no tie")

export function tradeColor(share: number | null | undefined): string {
  if (share === null || share === undefined || !Number.isFinite(share)) return TRADE_NONE
  let i = 0
  while (i < TRADE_BREAKS.length && share >= TRADE_BREAKS[i]) i++
  return TRADE_RAMP[i]
}

export function tradeBinLabels(): string[] {
  const b = TRADE_BREAKS
  return [`< ${b[0]}%`, ...b.slice(0, -1).map((x, i) => `${x}–${b[i + 1]}%`), `≥ ${b[b.length - 1]}%`]
}

const pctTxt = (x: number) => (x >= 10 ? x.toFixed(0) : x >= 1 ? x.toFixed(1) : x.toFixed(2))

/** Tooltip part for `partner` seen from the focused country `sel`: exports/imports shares and ranks for a top-10
 *  partner, otherwise the share of total goods trade; null when the dataset has nothing for the pair. */
export function tradePhraseFor(sel: string, selName: string, partner: string, trade: TradePartnersFile | null | undefined): string | null {
  const c = trade?.countries[sel]
  if (!c) return null
  const top = c.top.find((r) => r.iso3 === partner)
  if (top) {
    const parts: string[] = []
    if (top.exp_share != null) parts.push(`${pctTxt(top.exp_share)}% of ${selName}'s exports (#${top.exp_rank})`)
    if (top.imp_share != null) parts.push(`${pctTxt(top.imp_share)}% of imports (#${top.imp_rank})`)
    return parts.join(', ') || null
  }
  const s = c.shares[partner]
  return s != null ? `${pctTxt(s)}% of ${selName}'s goods trade` : null
}

export function topPartners(trade: TradePartnersFile | null | undefined, iso: string, n = 5): TradePartner[] {
  return trade?.countries[iso]?.top.slice(0, n) ?? []
}

/** Allies: countries sharing full membership of a bloc with `iso` (G7/G20 left out, as on the map), by bloc;
 *  plus treaty partners from the tracked treaty texts. */
export function alliesOf(iso: string, blocs: Bloc[], treaties: Treaty[]): { blocs: { bloc: Bloc; members: string[] }[]; treaty: { partner: string; treaty: Treaty }[] } {
  const out = blocs
    .filter((b) => !SKIP_BLOCS.has(b.id) && b.members.some((m) => m.iso3 === iso && m.status === 'member'))
    .map((b) => ({ bloc: b, members: b.members.filter((m) => m.status === 'member' && m.iso3 !== iso).map((m) => m.iso3) }))
  const treaty = treaties.filter((t) => t.parties.includes(iso)).flatMap((t) => t.parties.filter((p) => p !== iso).map((p) => ({ partner: p, treaty: t })))
  return { blocs: out, treaty }
}
