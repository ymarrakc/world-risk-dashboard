import type { Country } from './types'

type Named = Pick<Country, 'iso3' | 'name' | 'former_name'>

/** Search a country by its name, its former name (Naoero: formerly Nauru) or its ISO3 code.
 *  Exact match first, then a name that starts with the query, then one that contains it. */
export function findCountry<T extends Named>(list: T[], query: string): T | undefined {
  const q = query.trim().toLowerCase()
  if (!q) return undefined
  const names = (c: T) => [c.name, c.former_name].filter((n): n is string => !!n).map((n) => n.toLowerCase())
  return list.find((c) => c.iso3.toLowerCase() === q || names(c).includes(q))
    ?? list.find((c) => names(c).some((n) => n.startsWith(q)))
    ?? list.find((c) => names(c).some((n) => n.includes(q)))
}

/** True when the query appears in the name or former name, or equals the ISO3 code (ranking table filter). */
export function nameMatches(c: Named, needle: string): boolean {
  const q = needle.trim().toLowerCase()
  return !q || c.name.toLowerCase().includes(q) || !!c.former_name?.toLowerCase().includes(q) || c.iso3.toLowerCase() === q
}
