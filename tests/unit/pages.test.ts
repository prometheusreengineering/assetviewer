import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_DESCRIPTION, HOME_TITLE } from '../../src/pageText'
import { hashOf } from '../../src/slugs'
import worker from '../../worker/index'

const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const shard = (key: string) => hashOf(key) % 64
const HATS = { id: 'hat', slug: 'hats', label: 'Hats', count: 1234, card: 'lunar/hats-1.jpg' }

/** What the build writes, for one client with three hats. */
const build = (): Record<string, unknown> => ({
  '/seo/index.json': { outfit: 'outfit-1.jpg' },
  '/seo/essential/index.json': { card: 'essential-1.jpg', pages: [] },
  '/seo/all/index.json': { card: 'all-1.jpg', pages: [{ id: 'everything', slug: 'everything', label: 'All', count: 9000 }] },
  '/seo/lunar/index.json': {
    card: 'lunar-1.jpg',
    pages: [
      { id: 'everything', slug: 'everything', label: 'All', count: 2000 },
      HATS,
      { id: 'hat-2d', slug: 'hats-2d', label: 'Hats (2D)', count: 3, card: 'lunar-1.jpg', flat: 'image' },
    ],
  },
  '/seo/lunar/page-hats.json': [['/lunar/hats/crown', 'Crown'], ['/lunar/hats/a-b', '<b>A & B</b>']],
  [`/seo/lunar/items-${shard('hats/crown')}.json`]: {
    'hats/crown': { name: 'Crown', card: 'lunar/hats/crown-1.jpg', facts: [['Released', '2020-01-01']], related: [['a-b', '<b>A & B</b>']] },
  },
  [`/seo/lunar/items-${shard('hats/a-b')}.json`]: { 'hats/a-b': { name: '</script><b>$& "A"', facts: [], related: [] } },
  [`/seo/lunar/items-${shard('hats/crown-x')}.json`]: { 'hats/crown-x': { name: 'Crown', same: 'crown', facts: [], related: [] } },
  [`/seo/lunar/ids-${shard('1')}.json`]: { 1: ['hats', 'crown', 'Crown'] },
})
let files: Record<string, unknown>
const assets = vi.fn(async (request: Request) => {
  const { pathname } = new URL(request.url)
  if (pathname === '/') return request.headers.has('If-None-Match') ? new Response(null, { status: 304 }) : new Response(HTML, { headers: { 'Content-Type': 'text/html', ETag: '"home"', 'X-Frame-Options': 'SAMEORIGIN' } })
  return pathname in files ? Response.json(files[pathname]) : new Response(null, { status: 404 })
})
const get = (path: string, headers: Record<string, string> = {}) =>
  worker.fetch(new Request(`https://preview.example${path}`, { headers }), { ASSETS: { fetch: assets } }, { waitUntil: () => {} })
async function page(path: string) {
  const res = await get(path)
  const html = await res.text()
  const meta = (key: string) => new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`).exec(html)?.[1]
  return {
    res,
    html,
    meta,
    title: /<title>([^<]*)/.exec(html)![1],
    canonical: /rel="canonical" href="([^"]*)/.exec(html)![1]!.replace('https://assetviewer.prometheusreengineer.ing', ''),
    ld: JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!) as { '@graph': Record<string, unknown>[] },
    boot: /<div class="boot">([\s\S]*?)<\/div><!-- boot -->/.exec(html)![1]!,
  }
}

beforeEach(() => {
  files = build()
  assets.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('index.html', () => {
  it("says the same as the app's home page", () => {
    expect(HTML).toContain(`<title>${HOME_TITLE}</title>`)
    expect(HTML).toContain(`<meta name="description" content="${HOME_DESCRIPTION}" />`)
  })
})

describe('the page of an address', () => {
  it('an item: words, picture, structured data and links of its own', async () => {
    const p = await page('/lunar/hats/crown')
    expect(p.title).toBe('Crown, Lunar Client hat · Asset Viewer')
    expect(p.meta('og:title')).toBe('Crown, Lunar Client hat')
    expect(p.meta('twitter:title')).toBe('Crown, Lunar Client hat')
    expect(p.meta('description')).toBe(p.meta('og:description'))
    // a preview shows its own pictures, but the page is known by the real address
    expect(p.meta('og:image')).toBe('https://preview.example/cards/lunar/hats/crown-1.jpg')
    expect(p.meta('og:image:type')).toBe('image/jpeg')
    expect(p.canonical).toBe('/lunar/hats/crown')
    expect(p.meta('robots')).toMatch(/^index/)
    expect(p.meta('theme-color')).toBe('#c8d8e8')
    expect(p.ld['@graph'].map((x) => x['@type'])).toEqual(['WebSite', 'BreadcrumbList', 'ImageObject', '3DModel'])
    expect(p.boot).toContain('<dt>Released</dt><dd>2020-01-01</dd>')
    expect(p.boot).toContain('<a href="/lunar/hats/a-b">&#60;b&#62;A &#38; B&#60;/b&#62;</a>')
  })

  it("isn't the home page's to a cache, whose other headers stay", async () => {
    const res = await get('/lunar/hats', { 'If-None-Match': '"home"' })
    expect(res.status).toBe(200)
    expect(res.headers.get('ETag')).toBeNull()
    expect(res.headers.get('X-Frame-Options')).toBe('SAMEORIGIN')
  })

  it('a name can neither end the script nor add HTML', async () => {
    const p = await page('/lunar/hats/a-b')
    expect(p.title).toBe('&#60;/script&#62;&#60;b&#62;$&#38; &#34;A&#34;, Lunar Client hat · Asset Viewer')
    expect(p.html.match(/<\/script>/g)).toHaveLength(HTML.match(/<\/script>/g)!.length)
    expect(p.boot).not.toContain('<b>')
    // without a card of its own it has its category's
    expect(p.meta('og:image')).toContain('/cards/lunar/hats-1.jpg')
  })

  it('of several with one name, one is for search engines', async () => {
    const p = await page('/lunar/hats/crown-x')
    expect(p.canonical).toBe('/lunar/hats/crown')
    expect(p.meta('robots')).toMatch(/^noindex/)
  })

  it('older links show the item they are about', async () => {
    for (const path of ['/lunar/hat?item=1', '/lunar/everything?item=1', '/all/everything?item=lunar:1']) {
      const p = await page(path)
      expect(p.title, path).toBe('Crown, Lunar Client hat · Asset Viewer')
      expect(p.canonical).toBe('/lunar/hats/crown')
    }
  })

  it('a category, by its address or its id', async () => {
    for (const path of ['/lunar/hats', '/lunar/hat', '/lunar/hats/']) {
      const p = await page(path)
      expect(p.title, path).toBe('Lunar Client hats · Asset Viewer')
      expect(p.meta('description')).toContain('1,234 hats')
      expect(p.canonical).toBe('/lunar/hats')
      expect(p.boot).toContain('<a href="/lunar/hats/crown">Crown</a>')
    }
    expect((await page('/lunar/hats-2d')).meta('robots')).toMatch(/^noindex/)
    expect((await page('/lunar/hats/gone')).meta('robots')).toMatch(/^noindex/)
  })

  it('a client, with links to its categories', async () => {
    for (const path of ['/lunar', '/lunar/everything', '/Lunar']) {
      const p = await page(path)
      expect(p.title).toBe('Lunar Client cosmetics · Asset Viewer')
      expect(p.canonical).toBe('/lunar/everything')
      expect(p.boot).toContain('<a href="/lunar/hats">Hats (1,234)</a>')
      expect(p.meta('robots')).toMatch(/^index/)
    }
  })

  it('all clients together, and pictures', async () => {
    for (const path of ['/all', '/all/everything']) expect((await page(path)).meta('og:image')).toBe('https://preview.example/cards/all-1.jpg')
    const p = await page('/lunar/hats-2d')
    expect(p.meta('og:title')).toBe('Lunar Client 2D hats')
    expect(p.meta('og:description')).toBe('3 pictures to view and download.')
  })

  it('an outfit says what is worn', async () => {
    const p = await page('/lunar/outfit?o=hat:1,cloak:nope')
    expect(p.title).toBe('An outfit with Crown · Asset Viewer')
    expect(p.meta('og:image')).toContain('/cards/outfit-1.jpg')
    expect(p.meta('robots')).toMatch(/^noindex/)
    expect((await page('/all/outfit?o=hat:lunar:1')).title).toBe('An outfit with Crown · Asset Viewer')
  })

  it('a search says what for, with the picture of where it looks', async () => {
    const p = await page('/all/everything?q=%3Cwings%3E')
    expect(p.title).toBe('“&#60;wings&#62;” in every client · Asset Viewer')
    expect(p.meta('og:image')).toBe('https://preview.example/cards/all-1.jpg')
    expect((await page('/lunar/hats?q=x')).meta('og:image')).toContain('/cards/lunar/hats-1.jpg')
    expect(p.meta('robots')).toMatch(/^noindex/)
  })

  it("clients read from the viewer's own files have their name and nothing of theirs", async () => {
    const p = await page('/essential/hat?item=X')
    expect(p.title).toBe('Essential cosmetics · Asset Viewer')
    expect(p.canonical).toBe('/essential/everything')
    expect(p.meta('og:image')).toContain('/cards/essential-1.jpg')
  })

  it('has general words when the build left nothing to read, or something odd', async () => {
    files = {}
    for (const path of ['/lunar/hats/crown', '/lunar/hat?item=1', '/lunar/%E0%A4%A', '/all/__proto__', '/lunar/outfit?o=x:constructor'])
      expect((await page(path)).res.status, path).toBe(200)
    expect((await page('/lunar/hats')).title).toBe('Lunar Client cosmetics · Asset Viewer')
    files = { '/seo/lunar/index.json': 5 }
    expect((await page('/lunar/hats')).title).toBe(HOME_TITLE)
  })
})

describe('other addresses', () => {
  it('unknown ones give people the app with status 404, and nothing to search engines', async () => {
    const res = await get('/nonsense', { Accept: 'text/html' })
    expect(res.status).toBe(404)
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex')
    expect((await get('/lunar/a/b/c')).status).toBe(404)
    expect(await (await get('/assets/gone.js', { Accept: 'text/html' })).text()).toBe('')
  })
})
