// Map labels (cities, regions) for the focus view: data shape + screen-space decluttering.

export interface MarkerDatum {
  kind: 'city' | 'region' | 'territory'
  name: string
  lat: number
  lng: number
  capital?: boolean
}

/** Greedy label placement in screen space: markers are in priority order (cities first, then
 *  larger regions); a marker is shown only if its box does not overlap an earlier shown one. */
export interface Box { x0: number; y0: number; x1: number; y1: number }
/**
 * Greedy label placement in priority order: a label is hidden when it overlaps an earlier label or any blocker
 * (screen areas covered by the UI: sidebar cards, panels, top bar, footer).
 */
export function declutterBoxes(markers: MarkerDatum[], project: (m: MarkerDatum) => { x: number; y: number } | null, blockers: Box[] = []): boolean[] {
  const placed: Box[] = [...blockers]
  return markers.map((m) => {
    const p = project(m)
    if (!p || !Number.isFinite(p.x)) return false
    const w = m.name.length * (m.kind === 'city' ? 7.4 : 6.6) + (m.kind === 'city' ? 16 : 10)
    const b = m.kind === 'city'
      ? { x0: p.x - 6, y0: p.y - 9, x1: p.x - 6 + w, y1: p.y + 9 }
      : { x0: p.x - w / 2, y0: p.y - 8, x1: p.x + w / 2, y1: p.y + 8 }
    if (placed.some((q) => b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0)) return false
    placed.push(b)
    return true
  })
}

