// Same-origin proxy for the PolyPlus cosmetics catalog, whose API sends no CORS headers (run by worker/index.ts).
// Only that one JSON: the files it names are on a host that allows cross-origin requests.
import { ownHeaders, store, type EdgeCache, type WaitUntil } from './dawnProxy'

export const POLYPLUS_CATALOG = 'https://plus.polyfrost.org/cosmetics'
const CACHE_CONTROL = 'public, max-age=300'

export async function handlePolyplus(request: Request, fetcher: typeof fetch, cache?: EdgeCache, waitUntil?: WaitUntil): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 })
  // The query is dropped, so it can't be used to get past the cache.
  if (new URL(request.url).pathname !== '/polyplus/cosmetics') return new Response('Not found', { status: 404 })
  try {
    const key = new Request(POLYPLUS_CATALOG)
    const hit = await cache?.match(key)
    if (hit) return ownHeaders(hit, 'cosmetics.json', CACHE_CONTROL)
    const upstream = await fetcher(POLYPLUS_CATALOG)
    if (!upstream.ok) return new Response(null, { status: upstream.status })
    const res = ownHeaders(upstream, 'cosmetics.json', CACHE_CONTROL)
    await store(key, res, cache, waitUntil)
    return res
  } catch {
    return new Response(null, { status: 502 })
  }
}
