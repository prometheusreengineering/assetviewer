// Compares the catalogs that are read live (Dawn Client, PolyPlus, Laby Client) with the pages the live site has. An
// item added or renamed since the last deploy works in the viewer, but has no card, texts or place in the sitemap.
// Exit code 2 when a deploy would change that, 0 when there is nothing to do.
// Lunar Client isn't here: its items change only with the indexes (scripts/update-indexes.mjs).
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const ORIGIN = 'https://assetviewer.prometheusreengineer.ing'
const CLIENTS = ['dawn', 'polyplus', 'laby']
/** As in seo.mjs. */
const SHARDS = 64

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { port: 5391, watch: null, hmr: false }, logLevel: 'error' })
await server.listen()
// Two catalogs are read from the page's own address, through Vite's proxy here.
const own = server.resolvedUrls.local[0]
const { fetch } = globalThis
globalThis.fetch = (url, init) => fetch(typeof url === 'string' && url.startsWith('/') ? new URL(url, own) : url, init)

const { loadProvider } = await server.ssrLoadModule('/src/providers/index.ts')
const { pagesOf } = await server.ssrLoadModule('/scripts/seo/pages.ts')

/** Item id -> its page, address and name, as seo.mjs writes them. */
async function now(client) {
  const p = await loadProvider(client)
  await p.load()
  const items = new Map()
  for (const page of pagesOf(p)) if (!page.flat) for (const it of page.items) items.set(it.id, [page.slug, it.slug, it.name].join('\n'))
  if (!items.size) throw new Error('no items')
  return items
}
async function live(client) {
  const shards = await Promise.all(
    Array.from({ length: SHARDS }, async (_, i) => {
      const res = await fetch(`${ORIGIN}/seo/${client}/ids-${i}.json`, { signal: AbortSignal.timeout(30_000) })
      if (!res.ok) throw new Error(`the live site's list: ${res.status}`)
      return Object.entries(await res.json())
    }),
  )
  return new Map(shards.flat().map(([id, at]) => [id, at.join('\n')]))
}

let different = false
for (const client of CLIENTS) {
  try {
    const [a, b] = await Promise.all([live(client), now(client)])
    const added = [...b.keys()].filter((id) => !a.has(id)).length
    const removed = [...a.keys()].filter((id) => !b.has(id)).length
    const changed = [...b].filter(([id, at]) => a.has(id) && a.get(id) !== at).length
    console.log(`${client}: ${b.size} items, ${added} added, ${changed} renamed or moved, ${removed} removed`)
    different ||= added + removed + changed > 0
  } catch (e) {
    // A client that can't be reached tonight mustn't keep the others from being updated.
    console.log(`${process.env.CI ? '::warning::' : ''}${client} wasn't compared: ${e instanceof Error ? e.message : e}`)
  }
}
await server.close()
process.exit(different ? 2 : 0)
