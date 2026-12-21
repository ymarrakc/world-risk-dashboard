// One gate for every write to the address, browser history and saved settings. While the live demo runs the gate is
// closed: the demo changes the view, never the address, the Back button history or local / session storage.
let frozen = false
export const navFrozen = () => frozen
export function setNavFrozen(v: boolean) { frozen = v }
export function pushUrl(url: string) { if (!frozen) window.history.pushState(null, '', url) }
export function replaceUrl(url: string) { if (!frozen) window.history.replaceState(null, '', url) }
