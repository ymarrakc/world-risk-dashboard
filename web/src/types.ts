// Shapes of the JSON files written by pipeline/build.py (web/public/data/).

export type PillarId = 'economic' | 'fiscal' | 'governance' | 'geopolitical'
export type Weights = Record<PillarId, number>

export interface Provenance {
  source: string
  source_url: string
  as_of: string
}

export interface IndicatorValue extends Provenance {
  value: number
  year: number
  source_code?: string
  stale: boolean
  fallback: boolean
  score?: number | null
  detail?: string[] | null
  /** WGI only: published standard error of the estimate (same year) */
  se?: number | null
}

export interface ConflictSummary extends Provenance {
  year: number
  fatalities: number
  events: number
  conflicts: { name: string; type: string; fatalities: number }[]
}

export interface Country {
  iso3: string
  name: string
  /** former name, for recognition and search (Naoero: formerly Nauru); source in data/curated/m49_names.json */
  former_name?: string
  indicators: Record<string, IndicatorValue | null>
  history: Record<string, [number, number][]>
  /** pillar percentile among countries that have the pillar (0–100, higher = riskier) */
  pillars: Record<PillarId, number | null>
  /** raw pillar score before the percentile step */
  pillars_raw?: Record<PillarId, number | null>
  /** geopolitical sub-scores (0–100): security = highest component, dependency = average */
  subscores?: { security: number | null; dependency: number | null }
  n_pillars?: number
  neighbours?: string[] | null
  overall: number | null
  coverage: number
  insufficient: boolean
  rank: number | null
  /** thin-data countries only (METHODOLOGY §5): a provisional score from the pillars available; never an official score */
  provisional?: {
    score: number | null; pillars: Record<PillarId, number | null>; n_pillars: number; geopolitical_security_only: boolean
    coverage: number; reasons: string[]; missing: string[]; note: string
  }
  regime: ({ regime: string; year: number } & Provenance) | null
  conflict?: ConflictSummary | null
  leaders?: { role: string; name: string; since: string | null; source_url: string; as_of: string }[] | null
  region?: ({ id: string; name: string } & Provenance) | null
  facts?: ({ capital: string[]; languages: string[]; currency: string[]; languages_scope?: string } & Provenance) | null
  migration?: Migration | null
  exports?: ({ year: number; total_usd: number; items: { hs: string; name: string; share: number }[] } & Provenance) | null
  energy?: ({ primary: { year: number; shares: Record<string, number> } | null; electricity: { year: number; shares: Record<string, number> } | null; license: string } & Provenance) | null
}

export interface MigrationLink { name: string; iso3: string | null; value: number }

export interface Migration extends Provenance {
  year: number
  emigrants_total: number | null
  immigrants_total: number | null
  top_destinations: MigrationLink[]
  top_origins: MigrationLink[]
  license: string
}

export interface IndicatorHelp {
  scale: string
  measures: string
  why: string
  note?: string
}

export interface Benchmark {
  value: number
  label: string
  source: string
  source_url: string
}

export interface IndicatorDef {
  id: string
  label: string
  unit: string
  pillar?: PillarId
  direction?: 'higher_worse' | 'higher_better' | 'distance_from_target'
  source: string
  code: string
  fallback?: string | null
  always_available?: boolean
  /** Stage 2.2: counts in the pillar when present, never toward its minimum-indicator rule or coverage */
  optional?: boolean
  subscore?: 'security' | 'dependency'
  method?: string
  max_points?: number
  group?: string
  help?: IndicatorHelp
  benchmarks?: Benchmark[]
  /** short label for the compact Overview grid */
  short?: string
}

export interface SourceEntry {
  indicator: string
  code?: string
  source: string
  source_url: string
  as_of: string
  license: string
  role: string
}

export interface Meta {
  generated_at: string
  run_year: number
  history_window: [number, number]
  latest_window_start?: number
  stale_after_years: number
  coverage_threshold: number
  inflation_target: number
  pillars: PillarId[]
  pillar_labels?: Record<PillarId, string>
  subscores?: Record<string, string>
  min_pillars?: number
  spillover_cap?: number
  default_weights: Weights
  scored_indicators: IndicatorDef[]
  context_indicators: IndicatorDef[]
  sources: SourceEntry[]
  universe: { source: string; as_of: string; count: number }
  join_report: Record<string, unknown>
  counts: Record<string, number>
}

export interface GeoFeature {
  type: 'Feature'
  properties: { iso3: string; name: string; un_member: boolean }
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] }
}

export interface SmallState {
  iso3: string
  name: string
  lat: number
  lng: number
}

export type RelationType = 'sanction' | 'embargo' | 'trade_dispute' | 'armed_conflict'

export interface Relation {
  id: string
  from: string // ISO3 or bloc id (e.g. "EU", "UN")
  to: string
  type: RelationType
  subtype: string
  status: 'active' | 'eased' | 'ended'
  start: string | null
  end: string | null
  title: string
  source: string
  source_url: string
  as_of: string
}

export interface RelationsFile {
  generated_at: string
  blocs: Record<string, { name: string; members: string[]; source_url: string; as_of: string }>
  relations: Relation[]
  notes?: string[]
}

export interface ConflictEvent {
  lat: number
  lng: number
  iso3: string
  fatalities: number
  events: number
  year: number
}

export interface ConflictFile {
  source: string
  source_url: string
  as_of: string
  year: number
  cells: ConflictEvent[]
}

export interface BlocMember {
  iso3: string
  status: string // "member" | "partner" | ...
}

export interface Bloc {
  id: string
  name: string
  type: 'military_alliance' | 'economic_bloc' | 'political_forum' | 'commodity_cartel'
  members: BlocMember[]
  source: string
  source_url: string
  as_of: string
  official_source_url?: string
  official_count?: number | null
}

export interface AlliancesFile {
  generated_at: string
  blocs: Bloc[]
}

export interface Treaty {
  id: string
  parties: string[]
  title: string
  signed: string
  in_force: string | null
  clause_type: string
  article: string
  quote: string
  status: string
  source: string
  source_url: string
  as_of: string
}

export interface TreatiesFile { treaties: Treaty[]; not_added: { pair: string; title: string; reason: string }[] }

export interface DisputedFile {
  source: string; source_url: string; as_of: string; note: string
  features: { type: 'Feature'; properties: { name: string; group: string; note: string; un_note?: string; source: string; source_url: string; as_of: string }; geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] } }[]
}

/** Stage 3: top trading partners (IMF IMTS). Shares in % of the reporter's goods exports / imports / total trade. */
export interface TradePartner {
  iso3: string; rank: number; trade_share: number | null
  exp_share: number | null; imp_share: number | null; exp_rank: number | null; imp_rank: number | null
  exp_basis: 'reported' | 'mirror' | null; imp_basis: 'reported' | 'mirror' | null; estimated: boolean
}
export interface TradePartnersFile {
  source: string; source_url: string; api_url: string; license: string; as_of: string; dataset: string; note: string
  partner_names: Record<string, string>
  countries: Record<string, { year: number; partner_sum_exp_pct: number; partner_sum_imp_pct: number; top: TradePartner[]; shares: Record<string, number> }>
}

export interface Dataset {
  trade?: TradePartnersFile | null
  disputed?: DisputedFile | null
  treaties?: TreatiesFile | null
  meta: Meta
  countries: Country[]
  geo: { type: 'FeatureCollection'; features: GeoFeature[] }
  smallStates: SmallState[]
  relations: RelationsFile | null
  conflict: ConflictFile | null
  alliances: AlliancesFile | null
}

// ---------- Phase 3: sub-national focus view (data/admin1/{ISO3}.json, loaded lazily) ----------

export interface RegionDensity {
  value: number // people per km² of land area
  published: string // as published by the statistics office
  year: number
  population: number
}

export interface RegionFeature {
  type: 'Feature'
  properties: {
    name: string
    type: string | null
    code: string | null
    lat: number | null
    lng: number | null
    area_rank_km2: number
    density: RegionDensity | null
  }
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] }
}

export interface City {
  name: string
  lat: number
  lng: number
  pop_max: number
  capital: boolean
}

export interface Admin1File {
  iso3: string
  regions: { type: 'FeatureCollection'; features: RegionFeature[] }
  labels: { name: string; lat: number; lng: number }[]
  cities: City[]
  sources: {
    regions: Provenance
    cities: Provenance
    density: (Provenance & { year: number; unit: string }) | null
  }
}
