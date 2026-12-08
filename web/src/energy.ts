// Energy sites layer (final iteration, phase 5): pure helpers, unit-tested.
export interface EnergySite { name: string; fuel: string; capacity_mw: number; lat: number; lng: number; commissioned: number | null }
export interface EnergySitesFile { iso3: string; total: number; shown: number; outliers: number; status: string; source: string; source_url: string; license: string; year: number; as_of: string; sites: EnergySite[] }

/** Categorical colors per primary fuel (others grey). */
export const FUEL_COLORS: Record<string, string> = {
  Coal: '#a1887f', Oil: '#e57373', Gas: '#ffb74d', Nuclear: '#ba68c8', Hydro: '#4fc3f7', Wind: '#81e6d9',
  Solar: '#fff176', Biomass: '#9ccc65', Geothermal: '#f48fb1',
}
export const fuelColor = (f: string) => FUEL_COLORS[f] ?? '#9aa3ad'

/** Marker radius (degrees) grows with the square root of capacity, capped. */
export const siteRadius = (mw: number) => Math.min(0.4, 0.04 + Math.sqrt(Math.max(0, mw)) * 0.006)

/** Points for the globe; empty when the layer is off or no file is loaded (layer off = no markers). */
export function energyPoints(on: boolean, file: EnergySitesFile | null) {
  if (!on || !file) return []
  return file.sites.map((s) => ({ ...s, color: fuelColor(s.fuel), radius: siteRadius(s.capacity_mw) }))
}
