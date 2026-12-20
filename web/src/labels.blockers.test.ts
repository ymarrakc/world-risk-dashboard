// Labels never sit under the UI: blockers (sidebar cards, panels, top bar, footer) hide overlapping labels.
import { describe, expect, it } from 'vitest'
import { declutterBoxes, type MarkerDatum } from './labels'

const m = (name: string, x: number, y: number): MarkerDatum & { x: number; y: number } =>
  ({ kind: 'region', name, lat: 0, lng: 0, x, y } as unknown as MarkerDatum & { x: number; y: number })
const proj = (d: MarkerDatum) => d as unknown as { x: number; y: number }

describe('label blockers', () => {
  it('a label under a blocker is hidden, others stay', () => {
    const ms = [m('St. Petersburg', 100, 100), m('Moscow', 600, 300)]
    const sidebar = { x0: 0, y0: 0, x1: 380, y1: 800 }
    expect(declutterBoxes(ms, proj, [sidebar])).toEqual([false, true])
  })
  it('without blockers both labels show; overlapping labels keep priority order', () => {
    expect(declutterBoxes([m('A', 100, 100), m('B', 600, 300)], proj)).toEqual([true, true])
    expect(declutterBoxes([m('First', 300, 300), m('Second', 305, 302)], proj)).toEqual([true, false])
  })
  it('a label touching the edge of a blocker is hidden (partial overlap counts)', () => {
    expect(declutterBoxes([m('Edge label', 385, 100)], proj, [{ x0: 0, y0: 0, x1: 380, y1: 800 }])).toEqual([false])
  })
})
