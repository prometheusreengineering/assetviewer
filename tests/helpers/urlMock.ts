import { vi } from 'vitest'

/** Serves whole URLs (without their query) on top of the fetch installed before; unknown URLs of `hosts` are 404s. */
export function installUrls(files: Record<string, string | Uint8Array | object>, hosts: string[]) {
  const before = globalThis.fetch
  const requests: string[] = []
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    const body = files[url.split('?')[0]!]
    if (body === undefined && !hosts.some((h) => url.startsWith(h))) return before(input, init)
    requests.push(url)
    if (body === undefined) return new Response('', { status: 404 })
    return new Response(typeof body === 'string' ? body : body instanceof Uint8Array ? body.slice() : JSON.stringify(body))
  })
  vi.stubGlobal('caches', undefined)
  return requests
}
