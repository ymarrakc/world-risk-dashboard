// Bundle budget (run after `vite build`): the entry chunk stays small, and the heavy libraries load in their own chunks.
import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const html = readFileSync(join(dist, 'index.html'), 'utf8')
const entry = html.match(/src="[^"]*assets\/(index-[^"]+\.js)"/)?.[1]
if (!entry) throw new Error('entry chunk not found in dist/index.html')
const assets = readdirSync(join(dist, 'assets'))
const size = (f) => { const b = readFileSync(join(dist, 'assets', f)); return { raw: b.length, gz: gzipSync(b).length, text: b.toString('utf8') } }
const e = size(entry)
const BUDGET_GZ = 200 * 1024
const fail = []
if (e.gz > BUDGET_GZ) fail.push(`entry ${entry} is ${(e.gz / 1024).toFixed(0)} KB gzipped (budget ${BUDGET_GZ / 1024} KB)`)
// chunk file names (e.g. a shared chunk named "OrbitControls-xxxx.js" in the preload list) are not code: ignore them
const code = e.text.replace(/[\w-]+-[\w-]{8}\.js/g, '')
for (const sig of ['WebGLRenderer', 'react-globe', 'recharts', 'forceSimulation', 'OrbitControls', 'CSS2DRenderer']) if (code.includes(sig)) fail.push(`entry contains ${sig}: a heavy library leaked into the entry chunk`)
for (const chunk of ['GlobeView-', 'NetworkGraph-', 'NetworkGraph3D-', 'StatePanel-', 'CurrenciesCard-', 'ReplaysCard-', 'ContagionPanel-', 'ComparePage-', 'TrendChart-', 'ChokepointCard-', 'SourcesPage-', 'HowItWorks-'])
  if (!assets.some((a) => a.startsWith(chunk) && a.endsWith('.js'))) fail.push(`missing lazy chunk ${chunk}*.js`)
const rows = assets.filter((a) => a.endsWith('.js')).map((a) => ({ a, ...size(a) })).sort((x, y) => y.raw - x.raw)
for (const r of rows) console.log(`${r.a.padEnd(36)} ${(r.raw / 1024).toFixed(0).padStart(6)} KB  ${(r.gz / 1024).toFixed(0).padStart(5)} KB gz${r.a === entry ? '  (entry)' : ''}`)
if (fail.length) { console.error('Bundle check FAILED:\n- ' + fail.join('\n- ')); process.exit(1) }
console.log(`Bundle check OK: entry ${(e.gz / 1024).toFixed(0)} KB gzipped`)
