import { shortName } from './network'
import type { Country } from './types'

type Named = Pick<Country, 'iso3' | 'name' | 'former_name'>

/** Extra names people type, by ISO3: SEARCH ONLY, never displayed. The short names the app shows ("South Korea", "Laos") come
 *  from shortName(), and the UN name, former_name and ISO3 code from the data, so none of those is repeated here. */
export const SEARCH_ALIASES: Record<string, string[]> = {
  ARE: ['UAE', 'Emirates'],
  BEN: ['Dahomey'],
  BFA: ['Upper Volta'],
  BLR: ['Byelorussia'],
  CAF: ['CAR'],
  CHN: ['PRC', "People's Republic of China"],
  CIV: ['Ivory Coast'],
  COD: ['DRC', 'Democratic Republic of Congo', 'Congo-Kinshasa', 'Zaire'],
  COG: ['Republic of the Congo', 'Republic of Congo', 'Congo-Brazzaville'],
  CPV: ['Cape Verde'],
  CZE: ['Czech Republic'],
  FSM: ['Federated States of Micronesia'],
  GBR: ['UK', 'Great Britain', 'Britain'],
  IRL: ['Republic of Ireland'],
  IRN: ['Islamic Republic of Iran', 'Persia'],
  KGZ: ['Kyrgyz Republic'],
  KHM: ['Kampuchea'],
  KNA: ['St Kitts and Nevis'],
  KOR: ['ROK', 'S Korea'],
  LCA: ['St Lucia'],
  LKA: ['Ceylon'],
  MMR: ['Burma'],
  NLD: ['Holland'],
  NZL: ['NZ'],
  PRK: ['DPRK', 'N Korea'],
  SAU: ['KSA'],
  SVK: ['Slovak Republic'],
  SWZ: ['Swaziland'],
  THA: ['Siam'],
  TLS: ['East Timor'],
  TUR: ['Turkey'],
  USA: ['US', 'America'],
  VCT: ['St Vincent and the Grenadines'],
  WSM: ['Western Samoa'],
}

/** Places people look for that are not UN member states (the app's universe), matched on the normalized query. */
const NOT_COVERED: [string, RegExp][] = [
  ['Taiwan', /^taiw|\btaiwan\b|^chinese taipei$|^republic of china$|^twn$/],
  ['Kosovo', /^koso|\bkosov[oa]\b|^xkx$/],
  ['Palestine', /^pales|\bpalestin|^pse$/],
]
const notCovered = (q: string) => NOT_COVERED.find(([, re]) => re.test(q))?.[0]

/** Lower case, no accents, apostrophes or full stops (U.K. = UK); other punctuation is a space; "&" is "and"; no leading "the". */
export function normalizeName(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/ı/g, 'i').replace(/['’‘ʼʻ`´.]/g, '')
    .replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^the /, '')
}

/** Everything a country is found by, normalized. */
export function searchTerms(c: Named): string[] {
  return [...new Set([c.iso3, c.name, c.former_name ?? '', shortName(c.name), ...(SEARCH_ALIASES[c.iso3] ?? [])].map(normalizeName).filter(Boolean))]
}

/** Names two countries go by: always a choice, even though one of them has exactly that UN name ("Congo" = Republic of the Congo). */
const SHARED_NAMES: Record<string, string[]> = { congo: ['COG', 'COD'] }

const isShort = (q: string) => q.length < 3

/** The countries a query matches: exact (ISO3, name or alias), else a name that starts with it, else one that contains it.
 *  The first tier with a match is the whole result. One or two letters match exactly only, so "US" never reaches Australia. */
export function matchCountries<T extends Named>(list: T[], query: string): T[] {
  const q = normalizeName(query)
  if (!q || notCovered(q)) return []
  if (SHARED_NAMES[q]) return list.filter((c) => SHARED_NAMES[q].includes(c.iso3))
  const tier = (hit: (term: string) => boolean) => list.filter((c) => searchTerms(c).some(hit))
  const exact = tier((t) => t === q)
  if (exact.length || isShort(q)) return exact
  const starts = tier((t) => t.startsWith(q))
  return starts.length ? starts : tier((t) => t.includes(q))
}

/** What to say when nothing matches. */
export function noMatchMessage(query: string): string {
  const q = normalizeName(query)
  const place = notCovered(q)
  if (place) return `${place} is not among the 193 UN member states covered here.`
  if (isShort(q)) return `No exact match for “${query.trim()}”. Type at least 3 letters.`
  return `No match for “${query.trim()}” among the 193 UN member states covered here.`
}

/** The one country a query means, if it means exactly one. */
export function findCountry<T extends Named>(list: T[], query: string): T | undefined {
  const hits = matchCountries(list, query)
  return hits.length === 1 ? hits[0] : undefined
}

/** True when the query is empty or matches this country at any tier. */
export function nameMatches(c: Named, needle: string): boolean {
  return !needle.trim() || matchCountries([c], needle).length > 0
}
