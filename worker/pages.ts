// Every address answers with a page of its own: title, text and picture for search engines and for where the link is
// shown, and what the page is about in its HTML, which the app then replaces. The words are the app's (pageText.ts), the
// rest is in the small files the build wrote (scripts/seo.mjs). Without them a page has general words.
import { categoryText, clientText, flatText, itemText, localText, outfitText, searchText, SITE_NAME, tabTitle, type PageText } from '../src/pageText'
import { ALL, PROVIDERS } from '../src/providers/meta'
import { hashOf } from '../src/slugs'

/** The address search engines know a page by, whatever host answers. */
export const SITE = 'https://assetviewer.prometheusreengineer.ing'
/** As in scripts/seo.mjs. */
const SHARDS = 64

/** Reads one of the build's files; undefined when there is none. */
export type Read = <T>(path: string) => Promise<T | undefined>

interface PageEntry {
  id: string
  slug: string
  label: string
  count: number
  /** Pictures or files rather than models. */
  flat?: 'image' | 'file'
  card?: string
}
interface Index {
  card?: string
  pages: PageEntry[]
}
interface Item {
  name: string
  card?: string
  /** The one of the same name that search engines are told of. */
  same?: string
  facts: [string, string][]
  related: [string, string][]
}
type Id = [page: string, slug: string, name: string]

type Crumb = [name: string, path: string]
export interface Page {
  text: PageText
  /** The canonical address. */
  path: string
  /** Under /cards/, else the home page's picture. */
  card?: string
  /** What is on the picture. */
  alt?: string
  /** Search engines may list it. */
  index: boolean
  crumbs: Crumb[]
  /** More about the page, as schema.org has it. */
  things: object[]
  facts?: [string, string][]
  links?: { title: string; list: Crumb[] }
}

const shard = (key: string) => hashOf(key) % SHARDS
const param = (v: string | null) => (v ? v.slice(0, 120) : undefined)
function decoded(s: string) {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** Where an item is, by the id older links and outfits have. */
async function find(provider: string, id: string, read: Read): Promise<{ provider: string; at: Id } | undefined> {
  if (provider === ALL) {
    const i = id.indexOf(':')
    provider = id.slice(0, i)
    id = id.slice(i + 1)
  }
  if (provider === ALL || !Object.hasOwn(PROVIDERS, provider) || PROVIDERS[provider]!.local) return undefined
  const ids = await read<Record<string, Id>>(`seo/${provider}/ids-${shard(id)}.json`)
  return ids && Object.hasOwn(ids, id) ? { provider, at: ids[id]! } : undefined
}

async function itemPage(provider: string, page: string, slug: string, read: Read): Promise<Page | undefined> {
  const key = `${page}/${slug}`
  const [index, items] = await Promise.all([read<Index>(`seo/${provider}/index.json`), read<Record<string, Item>>(`seo/${provider}/items-${shard(key)}.json`)])
  const entry = index?.pages.find((p) => p.slug === page)
  if (!entry || !items || !Object.hasOwn(items, key)) return undefined
  const item = items[key]!
  const client = PROVIDERS[provider]!.name
  const base = `/${provider}/${page}`
  const path = `${base}/${encodeURIComponent(item.same ?? slug)}`
  const card = item.card ?? entry.card
  const text = itemText(client, entry.label, item.name)
  return {
    text,
    path,
    card,
    alt: item.card ? text.title : `${client} ${entry.label.toLowerCase()}`,
    index: !item.same,
    crumbs: [[client, `/${provider}/everything`], [entry.label, base], [item.name, path]],
    things: item.card
      ? [{ '@type': 'ImageObject', '@id': `${SITE}${path}#image`, contentUrl: `${SITE}/cards/${encodeURI(item.card)}`, name: text.title, width: 1200, height: 630 }, { '@type': '3DModel', name: item.name, description: text.description, url: SITE + path, image: { '@id': `${SITE}${path}#image` }, isPartOf: { '@id': `${SITE}/#site` } }]
      : [],
    facts: item.facts,
    links: { title: `More ${entry.label.toLowerCase()}`, list: item.related.map(([s, name]) => [name, `${base}/${encodeURIComponent(s)}`]) },
  }
}

/** What the page at this address (one of the app's) is about. */
export async function pageFor(url: URL, read: Read): Promise<Page> {
  const [provider = ALL, asked = 'everything', slug] = url.pathname.split('/').filter(Boolean).map(decoded)
  const id = provider.toLowerCase()
  const { name, local } = PROVIDERS[id]!
  const client = id === ALL ? undefined : name
  const main = `/${id}/everything`
  const query = url.searchParams

  if (asked === 'outfit') {
    const worn = (query.get('o') ?? '').split(',').slice(0, 24).map((x) => x.slice(x.indexOf(':') + 1)).filter(Boolean)
    const [names, cards] = await Promise.all([
      Promise.all(worn.map((x) => find(id, x, read).catch(() => undefined))),
      read<{ outfit?: string }>('seo/index.json'),
    ])
    const known = names.flatMap((n) => (n ? [n.at[2]] : []))
    return { text: outfitText(client, known), path: `/${id}/outfit`, card: cards?.outfit, alt: 'Try on this outfit', index: false, crumbs: [[name, main]], things: [] }
  }

  if (slug && !local && id !== ALL) {
    const page = await itemPage(id, asked, slug, read)
    if (page) return page
  }
  const linked = param(query.get('item'))
  if (linked && !local) {
    const found = await find(id, linked, read)
    const page = found && (await itemPage(found.provider, found.at[0], found.at[1], read))
    if (page) return page
  }

  const index = await read<Index>(`seo/${id}/index.json`)
  const search = param(query.get('q')?.trim() ?? null)
  const all = index?.pages.find((p) => p.slug === 'everything')
  if (local) {
    const text = localText(name)
    return { text, path: main, card: index?.card, alt: text.title, index: asked === 'everything', crumbs: [[name, main]], things: [] }
  }
  // By its address or, in older links, by the id the client has for it.
  const entry = index?.pages.find((p) => p.slug === asked) ?? index?.pages.find((p) => p.id === asked)
  const path = entry ? `/${id}/${entry.slug}` : main
  if (search) return { text: searchText(client, search), path, card: entry?.card ?? index?.card, alt: `${client ?? 'Minecraft'} cosmetics`, index: false, crumbs: [[name, main]], things: [] }
  if (!entry || entry === all) {
    return {
      text: clientText(client, all?.count ?? 0),
      path: main,
      card: index?.card,
      alt: client ? `A player wearing ${client} cosmetics` : 'Cosmetics of every client',
      index: asked === 'everything',
      crumbs: [[name, main]],
      things: [],
      links: index && { title: 'Categories', list: index.pages.filter((p) => !p.flat && p !== all).map((p) => [`${p.label} (${p.count.toLocaleString('en-US')})`, `/${id}/${p.slug}`]) },
    }
  }
  const text = entry.flat ? flatText(client, entry.label, entry.count, entry.flat) : categoryText(client, entry.label, entry.count)
  const list = entry.flat ? undefined : await read<[path: string, name: string][]>(`seo/${id}/page-${entry.slug}.json`)
  return {
    text,
    path,
    card: entry.card,
    alt: text.title,
    // An item that isn't there (any more) has nothing to say.
    index: !entry.flat && !slug,
    crumbs: [[name, main], [entry.label, path]],
    things: list ? [{ '@type': 'CollectionPage', name: text.title, description: text.description, url: SITE + path, isPartOf: { '@id': `${SITE}/#site` }, mainEntity: { '@type': 'ItemList', numberOfItems: entry.count, itemListElement: list.slice(0, 30).map(([p, n], i) => ({ '@type': 'ListItem', position: i + 1, name: n, url: SITE + p })) } }] : [],
    links: list && { title: entry.label, list: list.map(([p, n]) => [n, p]) },
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const link = ([name, path]: Crumb) => `<a href="${esc(path)}">${esc(name)}</a>`

/** The page's own part of the HTML: replaced by the app, seen only by what doesn't run it or when that takes long. */
function content(page: Page): string {
  const { text, crumbs, card, alt, facts, links } = page
  return [
    `<nav>${[link([SITE_NAME, '/']), ...crumbs.map(link)].join(' / ')}</nav>`,
    `<h1>${esc(text.title)}</h1><p>${esc(text.description)}</p>`,
    card && page.index ? `<img src="/cards/${esc(encodeURI(card))}" alt="${esc(alt ?? text.title)}" width="1200" height="630" loading="lazy" fetchpriority="low">` : '',
    facts?.length ? `<dl>${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '',
    links?.list.length ? `<h2>${esc(links.title)}</h2><ul>${links.list.map((l) => `<li>${link(l)}</li>`).join('')}</ul>` : '',
  ].join('')
}

/** index.html (the home page) made into `page`. `origin` is where this is served: a preview has its own pictures. */
export function fillPage(html: string, page: Page, origin: string): string {
  const { text, card, index } = page
  const url = SITE + page.path
  // The home page's has a version in its address (vite.config.ts).
  const picture = origin + (card ? `/cards/${encodeURI(card)}` : (/\/og\.png[^"]*/.exec(html)?.[0] ?? '/og.png'))
  const alt = page.alt ?? text.title
  // Functions, as a replacement text would read `$&` in a name as something else.
  const set = (re: RegExp, value: string) => (html = html.replace(re, (_, before: string, after: string) => before + value + after))
  const meta = (key: string, value: string) => set(new RegExp(`(<meta (?:name|property)="${key}" content=")[^"]*(")`), esc(value))
  set(/(<title>)[^<]*(<\/title>)/, esc(tabTitle(text.title)))
  set(/(<link rel="canonical" href=")[^"]*(")/, esc(url))
  meta('description', text.description)
  meta('robots', index ? 'index, follow, max-image-preview:large' : 'noindex, follow')
  meta('og:url', url)
  for (const site of ['og', 'twitter']) {
    meta(`${site}:title`, text.title)
    meta(`${site}:description`, text.description)
    meta(`${site}:image`, picture)
    meta(`${site}:image:alt`, alt)
  }
  if (card) meta('og:image:type', 'image/jpeg')
  const crumbs = { '@type': 'BreadcrumbList', itemListElement: [[SITE_NAME, '/'] as Crumb, ...page.crumbs].map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })) }
  const ld = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite', '@id': `${SITE}/#site`, name: SITE_NAME, url: `${SITE}/` }, crumbs, ...page.things] }
  // A name can't end the script.
  set(/(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/, JSON.stringify(ld).replace(/</g, '\\u003c'))
  set(/(<div class="boot">)[\s\S]*?(<\/div><!-- boot -->)/, content(page))
  return html
}
