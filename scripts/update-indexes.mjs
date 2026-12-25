// Points LUNAR_INDEXES (src/config.ts) at the indexes Lunar Client's launcher is given right now.
// Usage: node scripts/update-indexes.mjs [--check]   (--check changes nothing, exit code 1 if outdated)
// The launcher's own launch request needs no account on the public branch; its answer names both indexes:
// jitIndexUrl (every file) and indexUrl (the few files downloaded before the game starts).
// Dawn Client needs none of this: its assets_index.json has a fixed URL and is read fresh on every visit.
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { B, INDEXES } from './_load.mjs'

const CONFIG = new URL('../src/config.ts', import.meta.url)
// If the request starts failing, a newer launcher or game version is the first thing to try.
const LAUNCHER = '3.8.11'
const GAME = '1.21.11'

const id = randomUUID()
const res = await fetch('https://api.lunarclientprod.com/launcher/launch', {
  method: 'POST',
  signal: AbortSignal.timeout(30_000),
  headers: { 'Content-Type': 'application/json', 'X-Installation-Id': id },
  body: JSON.stringify({
    installation_id: id, os: 'win32', os_release: '10.0.26100', arch: 'x64', launcher_version: LAUNCHER,
    version: GAME, branch: 'master', module: 'fabric', args: [], canary_preference: 'OPT_OUT',
  }),
})
const body = await res.text()
if (!res.ok) throw new Error(`launch request: ${res.status} ${body.slice(0, 300)}`)
const { textures } = JSON.parse(body)
// The full index first, as in config.ts: later ones win where both list a file.
const latest = [textures?.jitIndexSha1, textures?.indexSha1]
if (!latest.every((h) => /^[0-9a-f]{40}$/.test(h ?? ''))) throw new Error(`no indexes in the answer: ${body.slice(0, 300)}`)

async function readIndex(hash) {
  const r = await fetch(`${B}/index/${hash}`, { signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`index ${hash}: ${r.status}`)
  const buf = Buffer.from(await r.arrayBuffer())
  if (createHash('sha1').update(buf).digest('hex') !== hash) throw new Error(`index ${hash}: content doesn't match its hash`)
  return buf.toString().split('\n').map((l) => l.split(' ')).filter(([p, h]) => p && h).map(([p, h]) => [p, h])
}
const load = async (ids) => new Map((await Promise.all(ids.map(readIndex))).flat())

if (latest.join() === INDEXES.join()) {
  console.log('Up to date:', latest.join(' '))
  process.exit(0)
}
const [before, after] = await Promise.all([load(INDEXES), load(latest)])
const added = [...after.keys()].filter((p) => !before.has(p)).length
const removed = [...before.keys()].filter((p) => !after.has(p)).length
const changed = [...after].filter(([p, h]) => before.has(p) && before.get(p) !== h).length
console.log(`${before.size} -> ${after.size} files: ${added} added, ${changed} changed, ${removed} removed`)
INDEXES.forEach((h, i) => console.log(`${h} -> ${latest[i]}`))
if (process.argv.includes('--check')) process.exit(1)

let src = readFileSync(CONFIG, 'utf8')
INDEXES.forEach((h, i) => { src = src.replace(h, latest[i]) })
writeFileSync(CONFIG, src)
console.log('Updated src/config.ts. Now run: node scripts/coverage.mjs, npm test')
