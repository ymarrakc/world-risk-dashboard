import { describe, expect, it } from 'vitest'
import { markTourSeen, TOUR_KEY, TOUR_STEPS, tourSeen } from './components/Tour'

describe('first-visit tour', () => {
  it('shows until dismissed, then is remembered', () => {
    const store = new Map<string, string>()
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
    expect(tourSeen(s)).toBe(false)
    markTourSeen(s)
    expect(store.get(TOUR_KEY)).toBe('done'); expect(tourSeen(s)).toBe(true)
  })
  it('storage errors never break the app (treated as seen; marking is a no-op)', () => {
    const bad = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(tourSeen(bad)).toBe(true); expect(() => markTourSeen(bad)).not.toThrow()
  })
  it('has five short steps covering the main features', () => {
    expect(TOUR_STEPS.map((s) => s.title)).toEqual(['Color the globe', 'Open a country', 'Layers', 'Networks', 'What if?'])
    for (const s of TOUR_STEPS) expect(s.text.length).toBeLessThan(200)
  })
})
