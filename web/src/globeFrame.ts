// Where the globe sits on screen (B2). The camera centres the selected country; shifting the globe by half the difference
// between the space taken on the left (rail or open rail panel) and on the right (country panel) puts the country in the
// middle of the visible area, never under the panel. Widths mirror styles.css (.rail, .sidebar.rail-panel, .panel).
export const RAIL_RIGHT = 58            // the icon rail's right edge
const PANEL_GAP = 12                    // .panel right: 12px
export function railPanelRight(vw: number, panel: string | null): number {
  if (!panel) return RAIL_RIGHT
  if (panel === 'fx' || panel === 'ranking') return 66 + (vw <= 1100 ? 440 : 460) // the wide panels
  return 66 + (vw <= 1100 ? 330 : 372)
}
export const countryPanelWidth = (vw: number) => (vw <= 1350 ? 360 : 400)
/** Horizontal globe offset in px (negative = left). Phones (<= 800 px) stack the panel below the globe: no offset. */
export function globeOffsetX(vw: number, selected: boolean, railPanel: string | null): number {
  if (vw <= 800) return 0
  if (!selected) return 190 // nothing open on the right: leave room for the cards on the left (unchanged)
  const left = railPanelRight(vw, railPanel), right = countryPanelWidth(vw) + PANEL_GAP
  return Math.round((left - right) / 2)
}
/** The middle of the visible globe area (for tests and checks): halfway between the left and right obstacles. */
export function visibleCentreX(vw: number, railPanel: string | null, selected: boolean): number {
  const left = railPanelRight(vw, railPanel), right = selected ? countryPanelWidth(vw) + PANEL_GAP : 0
  return (left + (vw - right)) / 2
}
