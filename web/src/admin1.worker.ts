// Loads and parses data/admin1/{ISO3}.json off the main thread (Step 1: no jank on click).
// Messages in: { id, url } to load, { cancel: id } to abort. Out: { id, data } or { id, error }.
const controllers = new Map<number, AbortController>()

self.onmessage = async (e: MessageEvent) => {
  const msg = e.data as { id?: number; url?: string; cancel?: number }
  if (msg.cancel !== undefined) { controllers.get(msg.cancel)?.abort(); controllers.delete(msg.cancel); return }
  const ac = new AbortController()
  controllers.set(msg.id!, ac)
  try {
    const res = await fetch(msg.url!, { signal: ac.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    ;(self as unknown as Worker).postMessage({ id: msg.id, data })
  } catch (err) {
    if (!ac.signal.aborted) (self as unknown as Worker).postMessage({ id: msg.id, error: String(err) })
  } finally {
    controllers.delete(msg.id!)
  }
}
