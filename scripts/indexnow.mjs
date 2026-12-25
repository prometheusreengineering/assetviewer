// Tells Bing and the other search engines of indexnow.org which pages a release adds, so they needn't find out by
// themselves (Google reads the sitemap only). Run by the workflows that deploy, in two steps: which pages are new can
// only be told before the deploy, and they can only be visited after it.
//   node scripts/indexnow.mjs find new.json   addresses in dist's sitemaps that the live site's don't have
//   node scripts/indexnow.mjs send new.json
// The key is public: it shows that whoever sends the list can put files on the site (public/<key>.txt).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const ORIGIN = 'https://assetviewer.prometheusreengineer.ing'
const [step, file] = process.argv.slice(2)
const pub = new URL('../public/', import.meta.url)

/** Every page of a sitemap, following those it lists. */
async function pages(read, map = `${ORIGIN}/sitemap.xml`) {
  const xml = await read(map)
  const found = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1].replaceAll('&amp;', '&'))
  return (await Promise.all(found.map((u) => (u.endsWith('.xml') ? pages(read, u) : u)))).flat()
}

if (step === 'find') {
  const built = await pages((u) => readFileSync(new URL(`../dist${new URL(u).pathname}`, import.meta.url), 'utf8'))
  const live = new Set(
    await pages(async (u) => {
      const res = await fetch(u)
      if (!res.ok) throw new Error(`${u}: ${res.status}`)
      return res.text()
    }),
  )
  const added = built.filter((u) => !live.has(u))
  writeFileSync(file, JSON.stringify(added))
  console.log(`${added.length} of ${built.length} pages are new`)
} else if (step === 'send') {
  const urls = JSON.parse(readFileSync(file, 'utf8'))
  const key = readdirSync(pub).find((f) => /^[0-9a-f]{32}\.txt$/.test(f)).slice(0, -4)
  // At most 10,000 at once.
  for (let i = 0; i < urls.length; i += 10_000) {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(ORIGIN).host, key, urlList: urls.slice(i, i + 10_000) }),
    })
    if (!res.ok) throw new Error(`IndexNow: ${res.status} ${await res.text()}`)
  }
  console.log(`${urls.length} pages sent`)
} else throw new Error('find or send')
