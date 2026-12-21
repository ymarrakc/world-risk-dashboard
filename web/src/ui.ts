import { useState } from 'react'

import { navFrozen } from './nav'

/** Open/closed state of a collapsible section, remembered for the browser session. */
export function useSessionOpen(id: string, initial = false): [boolean, (v: boolean) => void] {
  const key = `wrd:open:${id}`
  const [open, setOpen] = useState<boolean>(() => {
    try { const v = sessionStorage.getItem(key); return v === null ? initial : v === '1' } catch { return initial }
  })
  return [open, (v: boolean) => { setOpen(v); try { if (!navFrozen()) sessionStorage.setItem(key, v ? '1' : '0') } catch { /* private mode */ } }]
}
