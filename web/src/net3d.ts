// Networks 3D view: pure helpers (no three.js here, so they stay in the main bundle and are unit-tested).
// Informational only: the 3D view re-draws the same networks; it adds no score or measure.

import { navFrozen } from './nav'
export type Dim = '2d' | '3d'
export const DIM_KEY = 'wrd:net:dim'

/** Vertical extent of the risk axis, in scene units (risk 0 at the floor, 100 at the top). */
export const H3D = 420
/** Countries without a rank sit on their own shelf just below the floor; blocs and organizations on a shelf above the top. */
export const UNRANKED_LEVEL = -0.15 * H3D
export const HUB_LEVEL = 1.15 * H3D
export const FLOOR_Y = UNRANKED_LEVEL - 12

/**
 * Height of a node when "height = overall risk" is on: the overall score (0–100, higher = riskier) maps linearly to 0…H,
 * so low-risk countries sit lower. Unranked countries (no score) get a fixed shelf below the floor rather than a fake value;
 * hubs (blocs, organizations) have no score and sit on a shelf above the top. Scores outside 0–100 are clamped.
 */
export function heightOf(score: number | null | undefined, kind: 'country' | 'hub' = 'country', h = H3D): number {
  if (kind === 'hub') return 1.15 * h
  if (score == null || !Number.isFinite(score)) return -0.15 * h
  return (Math.max(0, Math.min(100, score)) / 100) * h
}

/** Axis ticks for the risk height (labels drawn next to the vertical axis). */
export const HEIGHT_TICKS: { y: number; label: string }[] = [
  { y: 0, label: '0 (lowest risk)' }, { y: H3D / 2, label: '50' }, { y: H3D, label: '100 (highest risk)' },
  { y: UNRANKED_LEVEL, label: 'unranked' }, { y: HUB_LEVEL, label: 'blocs and organizations' },
]

/** At most this many edges are drawn in 3D (the 2D Top K can be "all"; 3D keeps ~200 nodes smooth). */
export const MAX_3D_EDGES = 600
/**
 * The edges the 3D view draws: the shown edges in their order (strongest first, already capped by Top K and Min. strength),
 * hard-capped at MAX_3D_EDGES; removed (ghosted) edges of a Disruption scenario are always kept so the change stays visible.
 */
export function edgesFor3d<E>(edges: E[], isGhost: (e: E) => boolean = () => false, max = MAX_3D_EDGES): E[] {
  if (edges.length <= max) return edges
  const ghosts = edges.filter(isGhost)
  const rest = edges.filter((e) => !isGhost(e)).slice(0, Math.max(0, max - ghosts.length))
  return [...rest, ...ghosts]
}

/** 2D or 3D: the address wins (a shared link), then the last choice in local storage, then 2D. */
export function initialDim(urlDim: string | null | undefined, storage: Pick<Storage, 'getItem'> | null): Dim {
  if (urlDim === '3d' || urlDim === '2d') return urlDim
  try { return storage?.getItem(DIM_KEY) === '3d' ? '3d' : '2d' } catch { return '2d' }
}
export function rememberDim(d: Dim, storage: Pick<Storage, 'setItem'> | null) {
  if (navFrozen()) return // the live demo never changes saved settings
  try { storage?.setItem(DIM_KEY, d) } catch { /* private mode: the URL still carries it */ }
}

/** True when the browser can create a WebGL context (the 3D view needs it). */
export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')))
  } catch { return false }
}
