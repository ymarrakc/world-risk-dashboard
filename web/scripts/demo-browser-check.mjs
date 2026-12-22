// Headless browser check for the live demo. No dependency: Chrome DevTools protocol over Node's WebSocket.
// Usage: node scripts/demo-browser-check.mjs <app url> <screenshot dir> <width> [devtools port]
// One width per run; to run widths in parallel, start one Chrome per width (each with its own --user-data-dir and
// --remote-debugging-port), because tabs of one Chrome share local storage.
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [url = 'http://localhost:4173/world-risk-dashboard/', outDir = '../docs/screenshots/live-demo', widthArg = '1440', port = '9222'] = process.argv.slice(2)
const W = Number(widthArg)
const H = W >= 1440 ? 900 : W >= 1024 ? 768 : 844
const MOBILE = W <= 800
mkdirSync(outDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const errors = []
const checks = []
const check = (ok, what) => { checks.push([ok, what]); console.log(`  ${ok ? 'PASS' : 'FAIL'}  [${W}] ${what}`) }

// What each step must show (mode.ts pill and caption texts; rail panel titles; country panel heading)
const EXPECT = [
  { pill: null, panel: null, country: null, caption: 'Overall risk score' },
  { pill: null, panel: null, country: 'Egypt', caption: 'Overall risk score' },
  { pill: null, panel: null, country: 'Egypt', caption: 'Relations of Egypt' },
  { pill: null, panel: 'Map and layers', country: null, caption: 'Overall risk score', tags: ['Conflict events', 'Chokepoints & routes'] },
  { pill: 'What if: Suez and Bab-el-Mandeb closed', panel: 'What if (disruption)', country: null, caption: 'Scenario: Suez and Bab-el-Mandeb closed' },
  { pill: 'Replay: Ever Given blocks the Suez Canal', panel: 'What if (disruption)', country: null, caption: 'Replay: Ever Given blocks the Suez Canal' },
  { pill: 'Networks: Trade (all goods)', panel: 'Networks', country: null, caption: 'Networks: Trade (all goods)' },
  { pill: 'Contagion: Trade (all goods)', panel: 'Networks', country: null, caption: 'Contagion (stylized model, not a forecast): Trade (all goods), origin Suez Canal closed, alpha 0.5' },
  { pill: 'Commodity: Crude oil', panel: 'Commodities', country: null, caption: 'Crude oil: share of world production' },
  { pill: null, panel: 'Currencies', country: null, caption: 'Overall risk score' },
  { pill: null, panel: 'Ranking', country: null, caption: 'Overall risk score' },
  { pill: null, panel: 'Pillar weights', country: null, caption: 'Overall risk score' },
  { pill: null, panel: null, country: null, caption: 'Overall risk score' },
]

async function page() {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((r) => ws.addEventListener('open', r))
  let id = 0; const pending = new Map()
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(m.data)
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id) }
    if (d.method === 'Runtime.exceptionThrown') errors.push(`exception: ${d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text}`)
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(`console.error: ${d.params.args.map((a) => a.value ?? a.description).join(' ')}`)
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push(`log: ${d.params.entry.text} ${d.params.entry.url ?? ''}`)
  })
  // every call has a time limit, so a page that stops answering fails a check with a message instead of ending the script silently
  const send = (method, p = {}) => new Promise((res, rej) => {
    const i = ++id
    const t = setTimeout(() => { pending.delete(i); rej(new Error(`no answer from the browser to ${method} within 30 s`)) }, 30000)
    pending.set(i, (d) => { clearTimeout(t); res(d) }); ws.send(JSON.stringify({ id: i, method, params: p }))
  })
  ws.addEventListener('close', () => errors.push('the DevTools connection closed'))
  // a DevTools call sent while the page navigates can go unanswered (seen in long headless runs): retry once before failing
  const evOnce = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + expression); return r.result.result.value }
  const ev = async (expression) => { try { return await evOnce(expression) } catch (e) { if (!/no answer/.test(e.message)) throw e; await sleep(1000); return evOnce(expression) } }
  const until = async (expr, what, ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return true; await sleep(150) } throw new Error(`timeout waiting for ${what}`) }
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64')) }
  const key = async (k, code, vk) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk }) }
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: MOBILE })
  return { send, ev, until, shot, key, close: async () => { await send('Target.closeTarget', { targetId: target.id }).catch(() => {}); ws.close() } }
}

/** A real page load of `addr` (about:blank first, so a hash-only change still reloads); `setup` runs on clean storage first. */
async function load(p, addr, setup = null) {
  if (setup !== null) {
    await p.send('Page.navigate', { url }); await p.until(`!!document.querySelector('.rail')`, 'the app')
    await p.ev(`localStorage.clear(); sessionStorage.clear(); ${setup}; 0`)
  }
  await p.send('Page.navigate', { url: 'about:blank' }); await sleep(150)
  await p.send('Page.navigate', { url: url + addr })
  await p.until(`!!document.querySelector('.rail')`, 'the app'); await sleep(2500)
}
const SEEN = `localStorage.setItem('wrd:demo:v1', 'seen')`

const state = (p) => p.ev(`JSON.stringify({
  pill: document.querySelector('.mode-pill-text')?.textContent ?? null, caption: document.querySelector('.caption')?.textContent ?? '',
  panel: document.querySelector('.rail-panel .rail-head h2')?.textContent ?? null, country: document.querySelector('aside.panel h2')?.textContent ?? null,
  tab: document.querySelector('aside.panel nav.tabs .active')?.textContent ?? null, ctg: !!document.querySelector('.ctg-panel'), net: !!document.querySelector('.net-toolbar'),
  tags: [...document.querySelectorAll('.chip-tag')].map((t) => t.textContent), step: document.querySelector('.demo-count')?.textContent ?? null })`).then(JSON.parse)
const sig = (s) => JSON.stringify({ pill: s.pill, caption: s.caption.slice(0, 70), panel: s.panel, country: s.country, tab: s.tab, ctg: s.ctg, net: s.net, tags: s.tags })
const full = (p) => p.ev(`JSON.stringify({ href: location.href, hist: history.length, local: Object.entries(localStorage).sort(), session: Object.entries(sessionStorage).sort(),
  rows: [...document.querySelectorAll('.rail-panel .rank-table tbody tr')].slice(0, 3).map((r) => r.textContent) })`).then(JSON.parse)
/** Is the outlined element on screen and clear of the box? (phone: its top is in the space above the box, or below a top box) */
const boxClear = (p) => p.ev(`(() => {
  const t = document.querySelector('.demo-target'), b = document.querySelector('.demo-box'); if (!t || !b) return 'no ' + (t ? 'box' : 'outline')
  const r = t.getBoundingClientRect(), q = b.getBoundingClientRect()
  if (r.bottom < 0 || r.top > innerHeight || r.width === 0) return 'outline off screen'
  if (${MOBILE}) { if (b.classList.contains('top')) return r.top >= q.bottom - 1 || r.bottom > q.bottom + 40 ? 'ok' : 'covered'; return r.top >= -2 && r.top < q.top - 20 ? 'ok' : 'covered' }
  const hit = (e) => { if (!e) return false; const o = e.getBoundingClientRect(); return o.width > 0 && !(o.right <= q.left || q.right <= o.left || o.bottom <= q.top || q.bottom <= o.top) }
  return hit(t) ? 'covers the outline' : hit(document.querySelector('.legend-chip')) ? 'covers the legend' : hit(document.querySelector('aside.panel')) ? 'covers the country panel' : hit(document.querySelector('.rail-panel')) ? 'covers the rail panel' : 'ok' })()`)
const click = (p, sel, text) => p.ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => ${text ? `x.textContent.trim() === ${JSON.stringify(text)}` : 'true'}); if (!b) return false; b.click(); return true })()`)
/** Wait until step i shows what it should (its data may still be loading: the box never waits, the check does), max 12 s. */
const settle = async (i) => {
  const e = EXPECT[i]
  await p.until(`(() => { const pill = document.querySelector('.mode-pill-text')?.textContent ?? null, panel = document.querySelector('.rail-panel .rail-head h2')?.textContent ?? null,
    country = document.querySelector('aside.panel h2')?.textContent ?? null, cap = document.querySelector('.caption')?.textContent ?? ''
    return pill === ${JSON.stringify(e.pill)} && panel === ${JSON.stringify(e.panel)} && country === ${JSON.stringify(e.country)} && cap.startsWith(${JSON.stringify(e.caption)}) })()`, `step ${i + 1}`, 12000).catch(() => {})
  await sleep(1800) // flights and the box placement
}

const p = await page()
try {
  // 1. clean first visit: the welcome card, no Start here cards; Skip closes it for good
  await load(p, '', '')
  check(await p.ev(`!!document.querySelector('.welcome-card')`), 'clean first visit: welcome card shows')
  check(!(await p.ev(`!!document.querySelector('.starters')`)), 'clean first visit: Start here cards hidden while the card is open')
  await p.shot(`${W}-welcome.png`)
  await click(p, '.welcome-card button', 'Skip'); await sleep(300)
  check(!(await p.ev(`!!document.querySelector('.welcome-card')`)) && await p.ev(`!!document.querySelector('.starters')`), 'Skip closes the card; the Start here cards come back')
  await load(p, '')
  check(!(await p.ev(`!!document.querySelector('.welcome-card')`)), 'after a reload the card stays away')
  // 2. Start demo counts as seen
  await load(p, '', '')
  await click(p, '.welcome-card button', 'Start demo'); await sleep(1500)
  check(await p.ev(`!!document.querySelector('.demo-box')`), 'Start demo opens the demo box')
  await load(p, '')
  check(!(await p.ev(`!!document.querySelector('.welcome-card, .demo-box')`)), 'reload after Start demo: no welcome card')
  // 3. shared links: no card, the view untouched, the Demo button there
  for (const [addr, test] of [['?panel=fx', `document.querySelector('.rail-panel .rail-head h2')?.textContent === 'Currencies'`],
    ['#/c/FRA', `document.querySelector('aside.panel h2')?.textContent === 'France'`], ['?scn=cp.suez.100', `!!document.querySelector('.mode-pill-text')?.textContent.startsWith('What if')`]]) {
    await load(p, addr, ''); await sleep(1000)
    // the shared part of the address is unchanged (the app itself may add the parameters it implies, e.g. a scenario adds layers=maritime)
    const kept = await p.ev(`(() => { const want = new URL(${JSON.stringify(url + addr)}); const now = new URL(location.href)
      return now.hash === want.hash && [...want.searchParams].every(([k, v]) => now.searchParams.get(k) === v) })()`)
    const ok = !(await p.ev(`!!document.querySelector('.welcome-card')`)) && await p.ev(test) && kept
      && await p.ev(`(() => { const b = document.querySelector('.demo-btn'); const r = b?.getBoundingClientRect(); return !!r && r.width > 0 && r.right <= innerWidth && r.top >= 0 })()`)
    check(ok, `shared link ${addr}: no welcome card, view and address untouched, Demo button visible`)
  }
  // 4. all 13 steps with Next
  await load(p, '', SEEN)
  await click(p, '.demo-btn'); await sleep(2800)
  const forward = []
  for (let i = 0; i < 13; i++) {
    if (i) { await click(p, '.demo-box .demo-primary'); await settle(i) }
    const s = await state(p); forward.push(sig(s))
    const e = EXPECT[i]
    const ok = s.step === `${i + 1} of 13` && s.pill === e.pill && s.panel === e.panel && s.country === e.country && s.caption.startsWith(e.caption)
      && (!e.tags || e.tags.every((t) => s.tags.includes(t))) && (i !== 6 || s.net) && (i !== 7 || s.ctg)
    check(ok, `step ${i + 1}: pill, caption, panel and country as expected${ok ? '' : ` (got ${JSON.stringify(s)})`}`)
    let clear = await boxClear(p)
    for (let k = 0; k < 10 && clear !== 'ok'; k++) { await sleep(300); clear = await boxClear(p) } // the box re-places itself every 300 ms when a panel or legend grows
    check(clear === 'ok', `step ${i + 1}: outlined element on screen, the box covers none of it, the legend, the country panel or the rail panel${clear === 'ok' ? '' : ` (${clear})`}`)
    if (W === 1440 || i === 1 || i === 4) await p.shot(`${W}-step${String(i + 1).padStart(2, '0')}.png`)
  }
  // 5. back through every step: the same state as on the way forward
  for (let i = 11; i >= 0; i--) {
    await click(p, '.demo-box .demo-back'); await settle(i)
    const s = sig(await state(p))
    check(s === forward[i], `Back to step ${i + 1}: same state as on the way forward${s === forward[i] ? '' : ` (${s} vs ${forward[i]})`}`)
  }
  await click(p, '.demo-box .demo-skip'); await sleep(800)
  // 6. Next 12 times quickly: only the last step's view
  await click(p, '.demo-btn'); await sleep(400)
  for (let i = 0; i < 12; i++) await click(p, '.demo-box .demo-primary')
  await sleep(5000)
  { const s = await state(p); check(s.step === '13 of 13' && sig(s) === forward[12], `12 fast Next presses: only step 13's view on screen${s.step === '13 of 13' ? '' : ` (at ${s.step})`}`) }
  await click(p, '.demo-box .demo-primary'); await sleep(800)
  // 7. restore: a busy view (country open on a tab, a layer, changed weights, the Ranking panel), then exit at steps 3, 8 and 13
  await load(p, '?layers=conflict&panel=weights', SEEN)
  await p.ev(`(() => { const r = document.querySelector('.rail-panel input[type="range"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, String(Number(r.max) * 0.9)); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); return 0 })()`)
  await sleep(600)
  await click(p, '.rail [data-rail="ranking"]'); await sleep(600)
  await p.ev(`window.__wrd.select('FRA'); 0`); await sleep(3500)
  await click(p, 'aside.panel nav.tabs button', 'Economy'); await sleep(800)
  if (W < 1280) { await click(p, '.rail [data-rail="ranking"]'); await sleep(600) } // below 1280 px opening a country collapses the panel
  const busyState = sig(await state(p)), busyFull = await full(p)
  check(busyState.includes('"country":"France"') && busyState.includes('"tab":"Economy"') && busyState.includes('Ranking') && busyState.includes('Conflict events'), `busy view set up (France on Economy, Ranking panel, conflict layer, changed weights)`)
  for (const [exitAt, how] of [[3, 'Skip demo'], [8, 'Exit demo'], [13, 'Done'], [4, 'browser Back']]) {
    await click(p, '.demo-btn'); await sleep(2000)
    for (let i = 1; i < exitAt; i++) { await click(p, '.demo-box .demo-primary'); await sleep(350) }
    await sleep(3000)
    if (how === 'Skip demo') await click(p, '.demo-box .demo-skip')
    else if (how === 'Exit demo') await click(p, '.demo-btn')
    else if (how === 'Done') await click(p, '.demo-box .demo-primary')
    else await p.ev(`history.back(); 0`)
    await sleep(4000)
    const s = sig(await state(p)), f = await full(p)
    const same = s === busyState && f.href === busyFull.href && f.hist === busyFull.hist && JSON.stringify(f.local) === JSON.stringify(busyFull.local)
      && JSON.stringify(f.session) === JSON.stringify(busyFull.session) && JSON.stringify(f.rows) === JSON.stringify(busyFull.rows) && !(await p.ev(`!!document.querySelector('.demo-box')`))
    check(same, `exit at step ${exitAt} (${how}): view, address, weights (ranking rows), local and session storage restored; history length unchanged${same ? '' : ` (${s} | ${JSON.stringify(f).slice(0, 400)} vs ${busyState} | ${JSON.stringify(busyFull).slice(0, 400)})`}`)
  }
  // 8. Stay on this view at step 5: the view stays and the address holds it; that address in a new page shows the same view
  await load(p, '', SEEN)
  const hist0 = await p.ev('history.length')
  await click(p, '.demo-btn'); await sleep(1500)
  for (let i = 1; i < 5; i++) { await click(p, '.demo-box .demo-primary'); await sleep(400) }
  await sleep(3500)
  const at5 = sig(await state(p))
  await click(p, '.demo-box .demo-stay'); await sleep(1500)
  const stayHref = await p.ev('location.href'), afterStay = sig(await state(p))
  check(afterStay === at5 && stayHref.includes('scn=') && stayHref.includes('panel=whatif') && await p.ev('history.length') === hist0 + 1,
    `Stay on this view: the view stays, the address holds it (${stayHref.replace(url, '')}), one history entry`)
  await load(p, stayHref.replace(url, ''))
  { const s = sig(await state(p)); check(s === at5, `the Stay address in a new page shows the same view${s === at5 ? '' : ` (${s} vs ${at5})`}`) }
  // 9. keys and focus
  await load(p, '', SEEN)
  await click(p, '.demo-btn'); await sleep(2000)
  await p.key('ArrowRight', 'ArrowRight', 39); await sleep(2500)
  check((await state(p)).step === '2 of 13' && await p.ev(`document.activeElement?.className === 'demo-primary'`), 'Right arrow: next step; the focus stays on the box\'s primary button')
  await p.key('ArrowLeft', 'ArrowLeft', 37); await sleep(2500)
  check((await state(p)).step === '1 of 13', 'Left arrow: previous step')
  await p.ev(`window.__wrd.demo.go(11); 0`); await sleep(2500)
  await p.ev(`document.querySelector('.rail-panel input[type="range"]').focus(); 0`)
  await p.key('ArrowRight', 'ArrowRight', 39); await sleep(800)
  check((await state(p)).step === '12 of 13', 'arrow keys inside a slider do not change the step')
  await p.key('Escape', 'Escape', 27); await sleep(1500)
  check(!(await p.ev(`!!document.querySelector('.demo-box')`)) && await p.ev(`document.activeElement?.classList.contains('demo-btn')`), 'Esc exits the demo; the focus goes to the Demo button')
  // 10. reduced motion: no flights and no rotation
  if (!MOBILE) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    await load(p, '', SEEN)
    await click(p, '.demo-btn'); await sleep(1500)
    const a = await p.ev('JSON.stringify(window.__wrd.pov())'); await sleep(1200); const b = await p.ev('JSON.stringify(window.__wrd.pov())')
    await click(p, '.demo-box .demo-primary'); await sleep(250)
    const c = JSON.parse(await p.ev('JSON.stringify(window.__wrd.pov())')); await sleep(1500); const d = JSON.parse(await p.ev('JSON.stringify(window.__wrd.pov())'))
    check(a === b && Math.abs(c.altitude - d.altitude) < 0.02 && Math.abs(c.lat - d.lat) < 0.2, `reduced motion: the globe does not rotate and the camera jumps to Egypt without a flight (${JSON.stringify(c)} → ${JSON.stringify(d)})`)
    await p.send('Emulation.setEmulatedMedia', { features: [] })
  }
} catch (e) {
  check(false, `script error: ${e.message}`)
}
check(errors.length === 0, `no console or page errors${errors.length ? `: ${errors.slice(0, 5).join(' | ')}` : ''}`)
await p.close()
const failed = checks.filter(([ok]) => !ok).length
console.log(`[${W}] ${checks.length - failed} of ${checks.length} checks passed`)
process.exit(failed ? 1 : 0)
