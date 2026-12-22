// Headless browser check for the layout pass (ranking table, 3D axis labels, Networks on a phone, top bar, country panel).
// No dependency: Chrome DevTools protocol over Node's WebSocket.
// Usage: node scripts/layout-browser-check.mjs <app url> <screenshot dir> [devtools port]   (Chrome with --remote-debugging-port)
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const [url = 'http://localhost:4173/world-risk-dashboard/', outDir = '../docs/screenshots/layout-pass', port = '9222'] = process.argv.slice(2)
mkdirSync(outDir, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const errors = []
const checks = []
const check = (ok, what) => { checks.push([ok, what]); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${what}`) }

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
const send = (method, p = {}) => new Promise((res, rej) => {
  const i = ++id
  const t = setTimeout(() => { pending.delete(i); rej(new Error(`no answer from the browser to ${method} within 30 s`)) }, 30000)
  pending.set(i, (d) => { clearTimeout(t); res(d) }); ws.send(JSON.stringify({ id: i, method, params: p }))
})
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + expression.slice(0, 80)); return r.result.result.value }
const until = async (expr, what, ms = 25000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(expr).catch(() => false)) return true; await sleep(150) } throw new Error(`timeout waiting for ${what}`) }
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64')) }
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable')

/** A fresh page load of `addr` (the demo welcome card marked as seen, so it covers nothing). */
async function load(w, h, addr) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w <= 800 })
  await send('Page.navigate', { url }); await until(`!!document.querySelector('.rail')`, 'the app')
  await ev(`localStorage.clear(); sessionStorage.clear(); localStorage.setItem('wrd:demo:v1', 'seen'); 0`)
  await send('Page.navigate', { url: 'about:blank' }); await sleep(150)
  await send('Page.navigate', { url: url + addr }); await until(`!!document.querySelector('.rail')`, 'the app'); await sleep(2500)
}
const HIT = `const hit = (a, b) => !!a && !!b && a.width > 0 && b.width > 0 && !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5); const R = (s) => document.querySelector(s)?.getBoundingClientRect() ?? null`

try {
  for (const [w, h] of [[1440, 900], [1100, 800], [1024, 768], [390, 844]]) {
    console.log(`\n== ${w}x${h}`)
    // ranking table: no horizontal scrolling, all 8 headers inside the panel
    await load(w, h, '?panel=ranking')
    await until(`!!document.querySelector('.rail-panel .rank-table tbody tr')`, 'the ranking rows')
    const rk = JSON.parse(await ev(`(() => { const t = document.querySelector('.rail-panel .rank-table'), box = t.parentElement, p = document.querySelector('.rail-panel').getBoundingClientRect(), b = box.getBoundingClientRect()
      const ths = [...t.querySelectorAll('th')]
      return JSON.stringify({ scroll: box.scrollWidth, client: box.clientWidth, n: ths.length, outside: ths.filter((th) => { const r = th.getBoundingClientRect(); return r.left < Math.max(p.left, b.left) - 0.5 || r.right > Math.min(p.right, b.right) + 0.5 }).map((th) => th.textContent.trim()),
        firstRows: [...t.querySelectorAll('tbody tr')].slice(0, 3).map((r) => r.querySelector('.name-cell')?.title) }) })()`))
    check(rk.scroll <= rk.client, `${w}: ranking table fits its box without horizontal scrolling (${rk.scroll} <= ${rk.client})`)
    check(rk.n === 8 && rk.outside.length === 0, `${w}: all 8 ranking headers inside the panel${rk.outside.length ? ` (outside: ${rk.outside.join(', ')})` : ''}`)
    check(rk.firstRows[0] === 'Denmark', `${w}: rank order starts with the official #1 (${rk.firstRows.join(', ')})`)
    if (w === 1440 || w === 1100) await shot(`after-ranking-${w}.png`)
    // Currencies: all columns fit, also next to a classic 15 px scrollbar (macOS overlay scrollbars take no space, so force one)
    if (w > 800) {
      await load(w, h, '?panel=fx'); await until(`document.querySelectorAll('.fx-table tbody tr').length > 20`, 'the currencies')
      await ev(`(() => { const s = document.createElement('style'); s.textContent = '::-webkit-scrollbar { width: 15px; height: 15px }'; document.head.append(s); return 0 })()`); await sleep(400)
      const fx = JSON.parse(await ev(`(() => { const s = document.querySelector('.fx-scroll'), p = document.querySelector('.rail-panel'), l = s.querySelector('th:last-child').getBoundingClientRect(); return JSON.stringify({ bar: p.offsetWidth - p.clientWidth - 2, need: s.scrollWidth, have: s.clientWidth, cut: l.right > s.getBoundingClientRect().right + 0.5 }) })()`))
      check(fx.bar === 15 && fx.need <= fx.have && !fx.cut, `${w}: the "1Y trend" column is not cut off with a ${fx.bar} px scrollbar (${fx.need} <= ${fx.have})`)
      if (w === 1024) await shot('after-fx-1024.png')
      // country panel: the caret stays on the line of "Geopolitical exposure", also with a wider system font (Linux; Verdana stands in for it)
      for (const c of ['BRA', 'IRN']) {
        await load(w, h, `#/c/${c}`); await until(`!!document.querySelector('.pillar-sub .pillar-label')`, 'the pillar bars')
        const lines = await ev(`(() => { const l = document.querySelector('.pillar-sub .pillar-label'), one = document.querySelector('.pillar-row .pillar-label'); l.style.fontFamily = one.style.fontFamily = 'Verdana, "DejaVu Sans", sans-serif'; return l.getBoundingClientRect().height / one.getBoundingClientRect().height })()`)
        const room = await ev(`(() => { const l = document.querySelector('.pillar-sub .pillar-label'); return document.querySelector('.pillar-sub .bar-track').getBoundingClientRect().left - (l.getBoundingClientRect().left + l.scrollWidth) })()`)
        check(lines < 1.5 && room >= 0, `${w} ${c}: the caret stays on the label's line (${lines.toFixed(2)} lines) and clear of the bar (${Math.round(room)} px)`)
      }
      await load(w, h, '?panel=ranking')
    }
    // the search placeholder fits its input (desktop sizes; on a phone the input is full width)
    const ph = JSON.parse(await ev(`(() => { const i = document.querySelector('.topbar input'); const cs = getComputedStyle(i); const c = document.createElement('canvas').getContext('2d'); c.font = cs.font
      return JSON.stringify({ need: Math.ceil(c.measureText(i.placeholder).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)), have: i.clientWidth }) })()`))
    check(ph.have >= ph.need, `${w}: the search placeholder fits its input (${ph.need} <= ${ph.have} px)`)

    // What if panel: as tall as its content up to its max height, one scrollbar; "See all" shows the ranked table at once
    await load(w, h, '?scn=cp.bab_el_mandeb.100~cp.suez.100'); await until(`!!document.querySelector('.headline')`, 'the scenario headline')
    await ev(`[...document.querySelectorAll('.headline button')].find((b) => b.textContent === 'See all').click()`)
    await until(`document.querySelectorAll('.rail-panel .dis-table tbody tr').length >= 8`, 'the exposure table'); await sleep(400)
    const wi = JSON.parse(await ev(`(() => { const p = document.querySelector('.rail-panel'), b = p.getBoundingClientRect(), scrollers = [p, ...p.querySelectorAll('*')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1)
      const rows = [...p.querySelectorAll('.dis-table tbody tr')].filter((r) => { const q = r.getBoundingClientRect(); return q.top >= b.top && q.bottom <= Math.min(b.bottom, innerHeight) }).length
      return JSON.stringify({ h: Math.round(b.height), rows, inner: scrollers.filter((e) => e !== p).length, own: scrollers.includes(p), ne: !!p.querySelector('.dis-ne') }) })()`))
    check(wi.inner === 0, `${w}: no scroll box inside the What if panel`)
    if (w > 800) check(wi.rows >= 8, `${w}: "See all" shows ${wi.rows} ranked countries without scrolling (at least 8; panel ${wi.h} px)`)
    else check(!wi.own, `${w}: the What if panel flows with the page (no scroll box of its own)`)
    check(wi.ne, `${w}: the "Not estimated" list is under the table`)
    await shot(`after-whatif-${w}.png`)

    if (w > 800) {
      // 3D axis labels clear of the toolbar, the rail panel and the canvas edge, in the default camera
      await load(w, h, '?net=trade&dim=3d')
      await until(`document.querySelectorAll('.net3d-tick').length >= 5`, 'the 3D axis labels'); await sleep(4000)
      const ax = JSON.parse(await ev(`(() => { ${HIT}; const tb = R('.net-toolbar'), rp = R('.rail-panel'), cv = R('.net3d')
        const ls = [...document.querySelectorAll('.net3d-tick, .net3d-axis-title')].map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() }))
        return JSON.stringify({ n: ls.length, bad: ls.filter((l) => hit(l.r, tb) || hit(l.r, rp) || l.r.left < cv.left || l.r.right > cv.right || l.r.top < cv.top).map((l) => l.t) }) })()`))
      check(ax.n === 6 && ax.bad.length === 0, `${w}: all 6 axis labels clear of the toolbar, rail panel and canvas edge${ax.bad.length ? ` (not clear: ${ax.bad.join(', ')})` : ''}`)
      if (w === 1440 || w === 1100) await shot(`after-net3d-${w}.png`)
      // country panel: the View as buttons never cover it, at the end of its scroll too
      await load(w, h, '#/c/FRA')
      await until(`!!document.querySelector('aside.panel .panel-body')`, 'the country panel'); await sleep(1500)
      const pn = JSON.parse(await ev(`(() => { ${HIT}; const b = document.querySelector('aside.panel .panel-body'); const top = hit(R('.persona-dock'), R('aside.panel')); b.scrollTop = 1e6
        const tabs = [...document.querySelectorAll('aside.panel nav.tabs button')].map((x) => x.getBoundingClientRect()); const touching = tabs.slice(1).some((r, i) => Math.abs(r.top - tabs[i].top) < 4 && r.left - tabs[i].right < 0)
        return JSON.stringify({ top, end: hit(R('.persona-dock'), R('aside.panel')), touching }) })()`))
      check(!pn.top && !pn.end, `${w}: the View as buttons do not intersect the country panel (top and end of its scroll)`)
      check(!pn.touching, `${w}: the panel tabs do not overlap`)
      if (w === 1100) await shot('after-panel-1100.png')
    } else {
      // phone: the Networks canvas comes first and is not covered by the panel; the toolbar does not cover the rail
      for (const dim of ['2d', '3d']) {
        await load(w, h, `?net=trade&dim=${dim}`)
        await until(`!!document.querySelector('.net-graph canvas')`, 'the graph'); await sleep(2500)
        const ph2 = JSON.parse(await ev(`(() => { ${HIT}; const g = R('.net-graph')
          return JSON.stringify({ first: !!g && g.top >= 0 && g.top < innerHeight && g.height > 200, covered: hit(R('.rail-panel'), g), tbRail: hit(R('.net-toolbar'), R('.rail')) }) })()`))
        check(ph2.first && !ph2.covered, `390 ${dim}: the Networks canvas is in the first screen and not covered by the panel`)
        // the graph toolbar is one compact row and leaves the graph free
        const tb = JSON.parse(await ev(`(() => { const t = document.querySelector('.net-toolbar'), r = t.getBoundingClientRect(), g = document.querySelector('.net-graph').getBoundingClientRect(), kids = [...t.children].map((c) => c.getBoundingClientRect())
          t.scrollLeft = 1e6; const last = t.lastElementChild.getBoundingClientRect(), end = t.getBoundingClientRect()
          const out = { h: Math.round(r.height), share: r.height / g.height, oneRow: kids.every((k) => Math.abs(k.top + k.height / 2 - kids[0].top - kids[0].height / 2) < 4), inside: r.left >= 0 && r.right <= innerWidth, reach: last.right <= end.right + 1 }; t.scrollLeft = 0; return JSON.stringify(out) })()`))
        check(tb.oneRow && tb.h <= 48 && tb.share < 0.1 && tb.inside, `390 ${dim}: the graph toolbar is one row (${tb.h} px, ${Math.round(tb.share * 100)}% of the graph)`)
        check(tb.reach, `390 ${dim}: every toolbar button can be reached by scrolling the row sideways`)
        check(!ph2.tbRail, `390 ${dim}: the graph toolbar does not cover the rail`)
        await shot(`after-net-phone-${dim}.png`)
      }
    }
  }
} catch (e) {
  check(false, `script error: ${e.message}`)
}
check(errors.length === 0, `no console or page errors${errors.length ? `: ${errors.slice(0, 5).join(' | ')}` : ''}`)
await send('Target.closeTarget', { targetId: target.id }).catch(() => {}); ws.close()
const failed = checks.filter(([ok]) => !ok).length
console.log(`\n${checks.length - failed} of ${checks.length} checks passed`)
process.exit(failed ? 1 : 0)
