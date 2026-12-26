// What search engines and links need from the build, written into dist/ after `vite build` (npm run seo):
//   cards/           the picture of every page, item and client (1200x630, drawn by scripts/seo/cards.ts)
//   seo/             what worker/pages.ts fills the pages with, in small files: a page may read only a few
//   sitemap*.xml     every address, with its picture
// The catalogs are read from the clients' own servers, as the app does. Essential and Badlion Client only get a card
// with their name: nothing of theirs is read, stored or deployed.
//
// A card's file name holds a hash of what it shows, so one that exists somewhere needn't be drawn again: it is taken
// from node_modules/.cache/cards or from a site that has it (CARDS_FROM, addresses separated by spaces; the live site
// unless set). Only the rest is drawn, for at most CARDS_MINUTES (30); a page without a card shows its category's.
// `node scripts/seo.mjs home` only draws public/og.png, the home page's.
// CARDS_LIMIT=5 draws only so many of each category, to try things out.
import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createServer } from 'vite'

/** Raise it when the cards' look changes: all of them are drawn again. */
const VERSION = 1
const ORIGIN = 'https://assetviewer.prometheusreengineer.ing'
const PUBLIC = ['lunar', 'dawn', 'polyplus', 'laby']
const LOCAL = ['essential', 'badlion']
/** What the player on a client's card wears; other items of these categories when they are gone. */
const LOOKS = {
  lunar: { wings: 'Air Wings', hats: 'Royal Crown' },
  dawn: { wings: 'Fall 2025 Frozen Leaf Wing', hats: 'Frost Monarch Helmet' },
  polyplus: { wings: 'High Tech Wings', hats: 'Clockwork Hat' },
  laby: { wings: 'Archangel Wings', hats: 'Royal Crown' },
}
/** What the card of All providers shows some of. */
const MIX = ['wings', 'hats', 'pets', 'backpacks', 'shields', 'masks']
/** The details worth telling outside the viewer. */
const FACTS = ['Released', 'Collection', 'Themes', 'Colors', 'Position', 'Attached to', 'Duration', 'Animated', 'Animated model', 'Animated texture', 'Variants', 'Author']
/** Files each client's items are spread over. */
const SHARDS = 64
/** Links on a category's page; the sitemaps have all of them. */
const LINKS = 100
const RELATED = 12
const PAGES = 4

const root = fileURLToPath(new URL('../', import.meta.url))
const dist = `${root}dist/`
const cache = `${root}node_modules/.cache/cards/`
const limit = Number(process.env.CARDS_LIMIT) || Infinity
const started = Date.now()
const deadline = started + (Number(process.env.CARDS_MINUTES) || 30) * 60_000
const log = (text) => console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s] ${text}`)
const within = (p, ms) => {
  let timer
  return Promise.race([p, new Promise((_, no) => (timer = setTimeout(() => no(new Error(`took over ${ms / 1000} s`)), ms)))]).finally(() => clearTimeout(timer))
}
/** Runs `work` over `list`, `n` at a time. */
async function each(list, n, work) {
  let next = 0
  await Promise.all(Array.from({ length: n }, async (_, k) => {
    while (next < list.length) await work(list[next++], k)
  }))
}

const server = await createServer({ root, server: { port: 5390, watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
const url = `${server.resolvedUrls.local[0]}scripts/seo/cards.html`
const { hashOf, slugify } = await server.ssrLoadModule('/src/slugs.ts')
const { itemText } = await server.ssrLoadModule('/src/pageText.ts')
// Without a graphics card, as in CI, Chromium draws WebGL in software.
const browser = await chromium.launch({ args: process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [] })
async function open() {
  const page = await browser.newPage()
  await page.goto(url)
  await page.waitForFunction(() => window.seo, null, { timeout: 90_000 })
  return page
}
if (process.argv[2] === 'home') {
  await writeFile(`${root}public/og.png`, Buffer.from(await (await open()).evaluate(() => window.seo.home()), 'base64'))
  await browser.close()
  await server.close()
  process.exit()
}
const pages = await Promise.all(Array.from({ length: PAGES }, open))

// ---- catalogs -----------------------------------------------------------------
const clients = {}
await each([...PUBLIC, 'all'], PAGES, async (id, k) => {
  clients[id] = await within(pages[k].evaluate((p) => window.seo.catalog(p), id), 120_000)
  if (!clients[id].pages.some((p) => p.items.length)) throw new Error(`${id} has no items`)
  log(`${id}: ${clients[id].pages.reduce((n, p) => n + p.items.length, 0)} items`)
})

// ---- cards --------------------------------------------------------------------
const nameOf = (parts) => hashOf(JSON.stringify([VERSION, ...parts])).toString(36).padStart(7, '0')
/** file name (under cards/) -> how to draw it */
const cards = new Map()
function card(name, does, ...args) {
  const file = `${name}-${nameOf([does, ...args])}.jpg`
  cards.set(file, { does, args })
  return file
}
const STATIC = {
  outfit: card('outfit', 'plain', 'Try on this outfit.', 'In 3D, on your own skin', 'this outfit.'),
  essential: card('essential', 'plain', 'Essential', 'Cosmetics in 3D, from your own files'),
  badlion: card('badlion', 'plain', 'Badlion Client', 'Cosmetics in 3D, from your own files', 'Client'),
}
for (const id of PUBLIC) {
  const ids = Object.entries(LOOKS[id]).map(([slug, name]) => {
    const items = clients[id].pages.find((p) => p.slug === slug)?.items ?? []
    return (items.find((it) => it.name === name) ?? items[Math.floor(items.length / 2)])?.id
  })
  STATIC[id] = card(id, 'client', id, ids.filter(Boolean))
}
STATIC.all = card('all', 'category', 'all', MIX.flatMap((slug) => {
  const items = clients.all.pages.find((p) => p.slug === slug)?.items ?? []
  return [1, 2].flatMap((n) => items[Math.floor((items.length * n) / 3)]?.id ?? [])
}), 'Cosmetics', 'Every client')
for (const [id, client] of Object.entries(clients))
  for (const p of client.pages) {
    if (!p.items.length) continue
    const some = Array.from({ length: Math.min(12, p.items.length) }, (_, i) => p.items[Math.floor((i * p.items.length) / Math.min(12, p.items.length))].id)
    p.card = card(`${id}/${p.slug}`, 'category', id, some, p.label, id === 'all' ? 'Every client' : client.name)
  }
for (const id of PUBLIC)
  for (const p of clients[id].pages)
    p.items.slice(0, limit).forEach((it) => {
      const sub = itemText(clients[id].name, p.label, '').title.replace(/^, /, '')
      it.card = card(`${id}/${p.slug}/${it.slug.slice(0, 80)}`, 'item', id, it.id, sub[0].toUpperCase() + sub.slice(1), it.name)
    })

const have = new Set((await readdir(cache, { recursive: true }).catch(() => [])).map((f) => f.replaceAll('\\', '/')))
async function keep(file, bytes) {
  await mkdir(dirname(cache + file), { recursive: true })
  await writeFile(cache + file, bytes)
  have.add(file)
}
for (const from of (process.env.CARDS_FROM ?? ORIGIN).split(/\s+/).filter(Boolean)) {
  const listed = await fetch(`${from}/cards/index.json`).then((r) => (r.ok ? r.json() : [])).catch(() => [])
  const wanted = (Array.isArray(listed) ? listed : []).filter((f) => cards.has(f) && !have.has(f))
  await each(wanted, 40, async (f) => {
    const res = await fetch(`${from}/cards/${encodeURI(f)}`).catch(() => undefined)
    if (!res?.ok || res.headers.get('Content-Type') !== 'image/jpeg') return
    const bytes = await res.arrayBuffer().catch(() => undefined)
    if (bytes) await keep(f, Buffer.from(bytes))
  })
  log(`${wanted.length} cards from ${from}`)
}

const missing = [...cards.keys()].filter((f) => !have.has(f))
log(`${missing.length} of ${cards.size} cards to draw`)
const skin = await fetch('https://mc-heads.net/skin/MHF_Steve').then((r) => r.ok).catch(() => false)
let [drawn, blank] = [0, 0]
const problems = new Map()
async function draw(file, page) {
  const { does, args } = cards.get(file)
  // The stand-in for Steve is not what a card should show for good.
  if (!skin && (does === 'client' || /\/emotes\b/.test(file))) return void problems.set(file, 'no skin for the player')
  try {
    const r = await within(page.evaluate(([f, a]) => window.seo[f](...a), [does, args]), 60_000)
    // A model that can't be shown gets a card with its name, but one that only failed to load is tried again next time.
    if (r.error && /fetch|network|HTTP|\b[45]\d\d\b/i.test(r.error)) throw new Error(r.error)
    await keep(file, Buffer.from(r.jpeg, 'base64'))
    problems.delete(file)
    if (r.blank) problems.set(file, `drawn without a model: ${r.error ?? 'nothing to see'}`)
    blank += Number(r.blank ?? 0)
    if (++drawn % 500 === 0) log(`${drawn} drawn`)
  } catch (e) {
    problems.set(file, String(e).slice(0, 160))
  }
}
/** Nearly all of the time is waiting for files, so each page has several at once. */
async function drawAll(files) {
  const queue = [...files]
  await each(pages.map((_, k) => k), PAGES, async (k) => {
    while (queue.length && Date.now() < deadline) {
      await each(queue.splice(0, 300), 8, (f) => (Date.now() < deadline ? draw(f, pages[k]) : undefined))
      // A page keeps some memory of everything it has shown.
      await pages[k].close().catch(() => {})
      if (queue.length) pages[k] = await open()
    }
  })
}
await drawAll(missing)
// Once more: a server can have a bad moment, and so can a page.
const again = missing.filter((f) => !have.has(f) && problems.has(f))
if (again.length && Date.now() < deadline) {
  for (const k of pages.keys()) pages[k] = await open()
  await drawAll(again)
}
log(`${drawn} drawn (${blank} without a model), ${missing.filter((f) => !have.has(f)).length} not`)
for (const [file, why] of [...problems].slice(0, 40)) console.log(`  ${file}: ${why}`)
await browser.close()
await server.close()

// ---- files --------------------------------------------------------------------
await Promise.all(['cards', 'seo'].map((d) => rm(dist + d, { recursive: true, force: true })))
const shown = [...cards.keys()].filter((f) => have.has(f))
await Promise.all([...new Set(shown.map((f) => dirname(`${dist}cards/${f}`)))].map((d) => mkdir(d, { recursive: true })))
await each(shown, 32, (f) => copyFile(cache + f, `${dist}cards/${f}`))
const write = async (file, data) => {
  await mkdir(dirname(dist + file), { recursive: true })
  await writeFile(dist + file, typeof data === 'string' ? data : JSON.stringify(data))
}
await write('cards/index.json', shown)
/** The first of these cards that is there. */
const pick = (...files) => files.find((f) => f && have.has(f))

const words = (v) => (v === v.toUpperCase() && /[A-Z]{2}/.test(v) && !/\d/.test(v) ? v.toLowerCase().replace(/(^|, )\p{L}/gu, (c) => c.toUpperCase()) : v)
const factsOf = (facts) => FACTS.filter((k) => facts[k] && facts[k] !== 'No' && !(k === 'Variants' && facts[k] === '1')).map((k) => [k, words(String(facts[k]))])
const lead = (name) => name.split(' ')[0].toLowerCase()
/** Others of its collection or of a similar name, then its neighbors. */
function related(items, i) {
  const me = items[i]
  const near = items.map((it, j) => ({ it, far: Math.abs(i - j) })).filter((x) => x.it !== me && x.it.name !== me.name)
  const kin = (it) => Number(!!me.facts.Collection && it.facts.Collection === me.facts.Collection) + Number(lead(it.name) === lead(me.name))
  return near.sort((a, b) => kin(b.it) - kin(a.it) || a.far - b.far).slice(0, RELATED).map((x) => [x.it.slug, x.it.name])
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const entry = (path, image) => `<url><loc>${ORIGIN}${esc(path)}</loc>${image ? `<image:image><image:loc>${ORIGIN}/cards/${esc(encodeURI(image))}</image:loc></image:image>` : ''}</url>`
const sitemap = (rows) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${rows.join('\n')}\n</urlset>\n`
const main = [entry('/')]
const maps = ['sitemap-pages.xml']

for (const [id, client] of Object.entries(clients)) {
  const own = pick(STATIC[id])
  const index = { name: client.name, card: own, pages: client.pages.map(({ id, slug, label, count, flat, card }) => ({ id, slug, label, count, flat, card: pick(card, own) })) }
  await write(`seo/${id}/index.json`, index)
  const rows = []
  const shards = Array.from({ length: SHARDS }, () => ({}))
  const ids = Array.from({ length: SHARDS }, () => ({}))
  for (const p of client.pages) {
    if (p.flat) continue
    main.push(entry(`/${id}/${p.slug}`, pick(p.card, own)))
    if (!p.items.length) continue
    const byName = [...p.items].sort((a, b) => a.name.localeCompare(b.name, 'en'))
    const step = Math.max(1, byName.length / LINKS)
    await write(`seo/${id}/page-${p.slug}.json`, Array.from({ length: Math.min(LINKS, byName.length) }, (_, i) => byName[Math.floor(i * step)]).map((it) => [it.path, it.name]))
    if (id === 'all') continue
    // Of several with the same name, search engines are told of one.
    const first = new Map()
    for (const it of p.items) {
      const k = slugify(it.name)
      if (!first.has(k) || it.slug.length < first.get(k).slug.length) first.set(k, it)
    }
    byName.forEach((it, i) => {
      const main = first.get(slugify(it.name))
      const image = pick(it.card)
      shards[hashOf(`${p.slug}/${it.slug}`) % SHARDS][`${p.slug}/${it.slug}`] = { name: it.name, card: image, same: main === it ? undefined : main.slug, facts: factsOf(it.facts), related: related(byName, i) }
      ids[hashOf(it.id) % SHARDS][it.id] = [p.slug, it.slug, it.name]
      if (main === it) rows.push(entry(it.path, image))
    })
  }
  if (id === 'all') continue
  await each(shards, 16, (s) => write(`seo/${id}/items-${shards.indexOf(s)}.json`, s))
  await each(ids, 16, (s) => write(`seo/${id}/ids-${ids.indexOf(s)}.json`, s))
  await write(`sitemap-${id}.xml`, sitemap(rows))
  maps.push(`sitemap-${id}.xml`)
}
for (const id of LOCAL) {
  await write(`seo/${id}/index.json`, { card: pick(STATIC[id]), pages: [] })
  main.push(entry(`/${id}/everything`, pick(STATIC[id])))
}
await write('seo/index.json', { outfit: pick(STATIC.outfit) })
await write('sitemap-pages.xml', sitemap(main))
await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${maps.map((m) => `<sitemap><loc>${ORIGIN}/${m}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`)
const files = (await readdir(dist, { recursive: true })).length
log(`${files} files in dist`)
// Cloudflare takes 20,000 files a site on the free plan.
if (files > 19_000) throw new Error(`${files} files are close to more than Cloudflare takes`)
