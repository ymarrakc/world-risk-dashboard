// Starter cards: run an existing preset or view, then step aside; reopened from "Start here".
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { setStarterDismissed, STARTER_KEY, starterDismissed, STARTERS } from './components/StarterCards'
import { PRESETS } from './disruption'

describe('starter cards', () => {
  it('four cards, each mapped to an existing preset or view', () => {
    expect(STARTERS.map((s) => s.id)).toEqual(['hormuz', 'russia', 'crude_oil', 'riskiest'])
    for (const id of ['hormuz', 'russia']) expect(PRESETS.some((p) => p.id === id), id).toBe(true)
  })
  it('dismissal is remembered and can be undone', () => {
    const m = new Map<string, string>()
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
    expect(starterDismissed(s)).toBe(false)
    setStarterDismissed(true, s); expect(m.get(STARTER_KEY)).toBe('dismissed'); expect(starterDismissed(s)).toBe(true)
    setStarterDismissed(false, s); expect(starterDismissed(s)).toBe(false)
  })
  it('App: cards only when nothing is selected, no mode is on and no panel is open; a click hides them', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain('{!starterHidden && !selected && !pill && !railPanel && <StarterCards')
    expect(app).toMatch(/const runStarter = \(id: StarterId\) => \{\s*hideStarters\(\)/)
    expect(app).toContain('>Start here</button>')
  })
})
