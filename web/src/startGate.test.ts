import { describe, expect, it, vi } from 'vitest'
import { startGate } from './startGate'

describe('globe start-up gate', () => {
  it('ready before the ref is attached: set-up still runs, on mount (the reduce-motion bug)', () => {
    const run = vi.fn(), g = startGate<string>(run)
    g.onReady(undefined)
    expect(run).not.toHaveBeenCalled()
    g.onMount('globe')
    expect(run).toHaveBeenCalledExactlyOnceWith('globe')
  })
  it('ref attached before ready: set-up waits for ready', () => {
    const run = vi.fn(), g = startGate<string>(run)
    g.onMount('globe')
    expect(run).not.toHaveBeenCalled()
    g.onReady('globe')
    expect(run).toHaveBeenCalledExactlyOnceWith('globe')
  })
  it('repeated signals run it once', () => {
    const run = vi.fn(), g = startGate<string>(run)
    g.onReady(undefined); g.onReady('globe'); g.onMount('globe'); g.onReady('globe'); g.onMount('globe')
    expect(run).toHaveBeenCalledTimes(1)
  })
})
