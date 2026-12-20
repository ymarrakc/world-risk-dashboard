// US states: helpers and lazy loading (the file is never fetched until the United States is opened).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { commodityStates, currentValue, fmtStateValue, loadUsStates, resetUsStatesCache, stateBreaks, stateColor, toYear, type UsStatesFile } from './usStates'

const file = JSON.parse(readFileSync(join(__dirname, '..', 'public', 'data', 'us_states.json'), 'utf8')) as UsStatesFile

describe('US state helpers', () => {
  it('current values use the common period only', () => {
    expect(currentValue(file, file.states['US-CA'], 'population')).toBeGreaterThan(3.9e7)
    const ia = file.states['US-IA']
    if (ia.values.wheat_receipts && ia.values.wheat_receipts.year !== file.shares.wheat_receipts.year) expect(currentValue(file, ia, 'wheat_receipts')).toBeNull()
  })
  it('seven bins from six increasing quantile breaks; no data is grey', () => {
    const b = stateBreaks(file, 'gdp')
    expect(b.length).toBe(6)
    for (let i = 1; i < b.length; i++) expect(b[i]).toBeGreaterThanOrEqual(b[i - 1])
    expect(stateColor(null, b, '#000')).toBe('#000')
    expect(stateColor(b[5] + 1, b, '#000')).not.toBe(stateColor(b[0] - 1, b, '#000'))
  })
  it('formats values by unit and keeps missing as "no data"', () => {
    expect(fmtStateValue(39431263, 'people')).toBe('39.43M'); expect(fmtStateValue(4.3, '%')).toBe('4.3%')
    expect(fmtStateValue(4297449.8, 'US$ million')).toBe('$4.30T'); expect(fmtStateValue(null, '%')).toBe('no data')
  })
  it('links the app’s commodities to states: oil and gas, corn, soybeans, wheat', () => {
    expect(commodityStates(file, 'crude_oil')!.rows[0].name).toBe('Texas')
    expect(commodityStates(file, 'maize')!.rows[0].name).toBe('Iowa')
    expect(commodityStates(file, 'wheat')!.rows.length).toBe(5)
    expect(commodityStates(file, 'cobalt')).toBeNull()
  })
  it('monthly periods map to fractional years for the trend chart', () => {
    expect(toYear('2026-01')).toBe(2026); expect(toYear('2026-07')).toBe(2026.5); expect(toYear(2024)).toBe(2024)
  })
})

describe('lazy loading', () => {
  it('fetches the file once, on demand, and retries after a failure', async () => {
    resetUsStatesCache()
    let calls = 0
    const ok = (async () => { calls++; return { ok: true, json: async () => file } }) as unknown as typeof fetch
    await loadUsStates('/b/', ok); await loadUsStates('/b/', ok)
    expect(calls).toBe(1)
    resetUsStatesCache()
    const bad = (async () => ({ ok: false, status: 500 })) as unknown as typeof fetch
    await expect(loadUsStates('/b/', bad)).rejects.toThrow('HTTP 500')
    await loadUsStates('/b/', ok); expect(calls).toBe(2)
    resetUsStatesCache()
  })
  it('App loads it only when the United States is opened (or a US-linked commodity is selected), and the panel is a lazy chunk', () => {
    const app = readFileSync(join(__dirname, 'App.tsx'), 'utf8')
    expect(app).toContain("if (usStates || !(focusIso === 'USA' || selected === 'USA' || usLinked)) return")
    expect(app).toContain("const StatePanel = lazy(() => import('./components/StatePanel'))")
    expect(app).not.toMatch(/^import StatePanel/m)
    expect(app).not.toMatch(/us_states\.json/) // the URL lives in usStates.ts and is only used by loadUsStates
  })
})
