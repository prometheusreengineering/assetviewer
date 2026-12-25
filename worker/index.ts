// The site's Worker (Cloudflare Workers with static assets, see wrangler.jsonc): Dawn's files and index are proxied to
// the Dawn CDN, /polyplus/cosmetics to PolyPlus's catalog, everything else is the built site in dist/, whose
// index.html, with that page's own words and picture in it (pages.ts), is also the answer for every page's address
// (/lunar/hats, /lunar/wings/air-wings): the app reads it in the browser.
import { PROVIDER_IDS } from '../src/providers/meta'
import { handle, type EdgeCache } from './dawnProxy'
import { fillPage, pageFor } from './pages'
import { handlePolyplus } from './polyplusProxy'

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
}
interface Ctx {
  waitUntil(p: Promise<unknown>): void
}

/** The addresses src/router.ts has a page for. */
const PAGE = new RegExp(`^/(${PROVIDER_IDS.join('|')})(/[^/]+){0,2}/?$`, 'i')

async function page(url: URL, env: Env): Promise<Response> {
  const file = (path: string) => env.ASSETS.fetch(new Request(new URL(path, url)))
  // Not the visitor's request: its If-None-Match is about another page's words.
  const [home, about] = await Promise.all([
    file('/'),
    pageFor(url, async <T>(path: string) => {
      const res = await file(`/${path}`)
      return res.ok ? ((await res.json()) as T) : undefined
    }).catch((e) => void console.error(`${url.pathname}: ${e}`)),
  ])
  if (!home.ok || !about) return home
  const headers = new Headers(home.headers)
  headers.delete('ETag')
  headers.delete('Content-Length')
  return new Response(fillPage(await home.text(), about, url.origin), { headers })
}

export default {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const { pathname } = new URL(request.url)
    // The proxied addresses share their first part with those providers' pages (/dawn/hats); they are the ones in
    // wrangler.jsonc's run_worker_first.
    const proxy = /^\/dawn\/(assets_index\.json$|game\/)/.test(pathname) ? handle : pathname === '/polyplus/cosmetics' ? handlePolyplus : undefined
    if (proxy) {
      const edge = (globalThis as unknown as { caches: { default: EdgeCache } }).caches.default
      return proxy(request, fetch, edge, (p) => ctx.waitUntil(p))
    }
    // Existing files never get here (only the proxied paths run this Worker first).
    if (PAGE.test(pathname)) return page(new URL(request.url), env)
    const res = await env.ASSETS.fetch(request)
    if (res.status !== 404) return res
    // public/_headers marks all of /assets/* immutable, which must not hold for a file that isn't there.
    const missing = new Response(res.body, res)
    missing.headers.set('Cache-Control', 'no-store')
    // A person with a mistyped address gets the app, which goes to its home page; a missing file stays empty, or a tab
    // from before a release would take the page for the script it asked for.
    if (request.method !== 'GET' || pathname.startsWith('/assets/') || !request.headers.get('Accept')?.includes('text/html')) return missing
    const home = await env.ASSETS.fetch(new Request(new URL('/', request.url)))
    const headers = new Headers(home.headers)
    headers.set('Cache-Control', 'no-store')
    headers.set('X-Robots-Tag', 'noindex')
    return new Response(home.body, { status: 404, headers })
  },
}
