// Headless browser check for moving between the map and the pages (Compare, How it works, Sources), both ways, without a reload.
// No dependency: Chrome DevTools protocol over Node's WebSocket.
// Usage: node scripts/views-browser-check.mjs <app url> [devtools port]   (Chrome with --remote-debugging-port)
const [url = 'http://localhost:4173/world-risk-dashboard/', port = '9222'] = process.argv.slice(2)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const checks = [], errors = []
const check = (ok, what) => { checks.push([ok, what]); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${what}`) }
const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0; const pending = new Map()
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data)
  if (d.id) { pending.get(d.id)?.(d); pending.delete(d.id) }
  if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description?.split('\n')[0] ?? d.params.exceptionDetails.text)
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200))
})
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result.result.value
const until = async (e, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await ev(e)) return true; return false }
await send('Page.enable'); await send('Runtime.enable')
await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }) // always the build that is served now
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
const load = async (addr) => { await send('Page.navigate', { url: 'about:blank' }); await sleep(150); await send('Page.navigate', { url: url + addr }) }
await load(''); await until(`!!document.querySelector('.app')`); await ev(`localStorage.setItem('wrd:demo:v1', 'seen'); 0`)

const MAP = `!!document.querySelector('.app .topbar') && !!document.querySelector('canvas')`
const heading = (t) => `[...document.querySelectorAll('h1, h2')].some((h) => ${t}.test(h.textContent)) && !document.querySelector('.app .topbar')`
const PAGES = [['#/compare/JPN/TUN', 'Compare', heading('/Japan/')], ['#/how', 'How it works', heading('/how it works/i')], ['#/sources', 'Sources', heading('/sources/i')]]
const step = async (what, act, cond) => { const n = errors.length; await act(); const ok = await until(cond); await sleep(300); check(ok && errors.length === n, `${what}${errors.length > n ? ` (${errors[n].slice(0, 90)})` : ok ? '' : ' (did not show)'}`) }
const go = (h) => () => ev(`location.hash = '${h}'; 0`)
for (const [h, name, cond] of PAGES) {
  await load(''); await until(MAP)
  await step(`map -> ${name}`, go(h), cond)
  await step(`${name} -> browser Back -> map`, () => ev('history.back(); 0'), MAP)
  await step(`map -> ${name} again`, go(h), cond)
  await load(h)
  await step(`${name} opened directly`, async () => {}, cond)
  await step(`${name} opened directly -> map`, go('#/'), MAP)
}
// the ways a visitor gets there
await load('#/c/FRA'); await until(`!!document.querySelector('.compare-to input')`)
await step('"Compare to…" in a country panel', () => ev(`(() => { const i = document.querySelector('.compare-to input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Japan'); i.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(() => i.form.requestSubmit(), 100); return 0 })()`), heading('/Japan/'))
for (const [label, h, cond] of [['Sources', '#/sources', PAGES[2][2]], ['How it works', '#/how', PAGES[1][2]]]) {
  await load(''); await until(MAP)
  await step(`footer link "${label}"`, () => ev(`document.querySelector('footer a[href="${h}"], a[href="${h}"]').click(); 0`), cond)
  await load(''); await until(MAP); await ev(`document.querySelector('.demo-btn').click(); 0`); await until(`!!document.querySelector('.demo-box')`); await sleep(500)
  await step(`footer link "${label}" during the demo`, () => ev(`document.querySelector('a[href="${h}"]').click(); 0`), cond)
  await sleep(900); check(await ev(cond), `"${label}" stays open after the demo has ended`)
  await step(`"${label}" -> map after the demo`, go('#/'), MAP)
}
// the globe finishes starting, also with "reduce motion" on: an opened country moves the globe and its panel fills in
const DONE = (name, city) => `document.querySelector('aside.panel')?.textContent.includes('${name}') && !document.querySelector('.skeleton') && document.querySelector('.globe-wrap')?.textContent.includes('${city}')`
const motion = (value) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] })
for (const [value, name] of [['reduce', 'reduce motion'], ['no-preference', 'normal motion']]) {
  await motion(value); await load(''); await until(MAP); await sleep(1500)
  await go('#/c/FRA')(); check(await until(DONE('France', 'Paris'), 8000), `${name}: map -> France moves the globe and fills the panel`)
}
await motion('reduce')
for (let i = 1; i <= 5; i++) { await load('#/c/EGY'); await until(MAP); check(await until(DONE('Egypt', 'Cairo'), 8000), `reduce motion: Egypt opened directly (${i} of 5)`) }
await motion('')
check(errors.length === 0, `no console or page errors${errors.length ? `: ${[...new Set(errors)].slice(0, 3).join(' | ')}` : ''}`)
console.log(`${checks.filter(([ok]) => ok).length} of ${checks.length} checks passed`)
await send('Target.closeTarget', { targetId: target.id }); ws.close()
process.exit(checks.every(([ok]) => ok) ? 0 : 1)
