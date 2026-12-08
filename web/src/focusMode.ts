// Focus mode (final iteration, phase 4): pure helpers, unit-tested.
import { mix } from './colors'

/** Single clicks wait `delay` ms. A second click within that time is a double-click: the pending
 *  click is cancelled and clicks are ignored for another `delay` ms. This works whatever order the
 *  browser's dblclick and the globe's click callbacks arrive in, so a double-click never selects. */
export function makeClickGate<T>(onSingle: (arg: T) => void, delay = 260,
  timers: { set: (f: () => void, ms: number) => number; clear: (id: number) => void; now: () => number } = {
    set: (f, ms) => window.setTimeout(f, ms), clear: (id) => window.clearTimeout(id), now: () => performance.now(),
  }) {
  let pending: number | null = null
  let last = -Infinity
  let blockedUntil = -Infinity
  const cancel = () => { if (pending !== null) { timers.clear(pending); pending = null } }
  return {
    click(arg: T) {
      const t = timers.now()
      if (t < blockedUntil) return
      if (pending !== null && t - last < delay) { cancel(); blockedUntil = t + delay; return }
      cancel()
      last = t
      pending = timers.set(() => { pending = null; onSingle(arg) }, delay)
    },
    dblclick() {
      cancel()
      blockedUntil = timers.now() + delay
    },
  }
}

export const FOCUS_GREY = '#1c222c'

/** In focus mode every country except the selected one is greyed out (color only, no geometry change). */
export function focusColor(base: string, iso3: string, selected: string | null, active: boolean): string {
  return active && selected && iso3 !== selected ? mix(base, FOCUS_GREY, 0.78) : base
}
