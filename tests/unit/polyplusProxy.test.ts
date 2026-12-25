import { describe, expect, it, vi } from 'vitest'
import { handlePolyplus, POLYPLUS_CATALOG } from '../../worker/polyplusProxy'

const req = (path: string, init?: RequestInit) => new Request('https://assetviewer.prometheusreengineer.ing' + path, init)
const upstream = () => vi.fn(async () => new Response('{"cosmetics":[]}', { headers: { 'Set-Cookie': 'a=b', 'Content-Type': 'text/html' } }))

describe('PolyPlus proxy', () => {
  it('only serves the catalog', async () => {
    const fetcher = upstream()
    for (const p of ['/polyplus/', '/polyplus/cosmetics/1', '/polyplus/https://evil.example', '/polyplus/account']) {
      expect((await handlePolyplus(req(p), fetcher)).status, p).toBe(404)
    }
    expect((await handlePolyplus(req('/polyplus/cosmetics', { method: 'POST' }), fetcher)).status).toBe(405)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('answers with its own headers, never the origin\'s', async () => {
    const fetcher = upstream()
    const res = await handlePolyplus(req('/polyplus/cosmetics'), fetcher)
    expect(fetcher).toHaveBeenCalledWith(POLYPLUS_CATALOG)
    expect(await res.json()).toEqual({ cosmetics: [] })
    expect(res.headers.get('Set-Cookie')).toBeNull()
    expect(res.headers.get('Content-Type')).toContain('json')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=300')
  })

  it('a query does not get past the cache', async () => {
    const kept = new Map<string, Response>()
    const cache = { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, res: Response) => void kept.set(r.url, res) }
    const fetcher = upstream()
    await handlePolyplus(req('/polyplus/cosmetics'), fetcher, cache)
    await handlePolyplus(req('/polyplus/cosmetics?bust=1'), fetcher, cache)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('passes a failure on without its body, and does not keep it', async () => {
    const put = vi.fn()
    const down = await handlePolyplus(req('/polyplus/cosmetics'), vi.fn(async () => new Response('secret', { status: 503 })), { match: async () => undefined, put })
    expect([down.status, await down.text()]).toEqual([503, ''])
    expect(put).not.toHaveBeenCalled()
    expect((await handlePolyplus(req('/polyplus/cosmetics'), vi.fn(async () => Promise.reject(new Error('offline'))))).status).toBe(502)
  })
})
