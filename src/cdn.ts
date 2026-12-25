import { CDN_BASE } from './config'

const CACHE_NAME = 'assetviewer-cdn-v1'
const inflight = new Map<string, Promise<ArrayBuffer>>()

export const fileUrl = (hash: string) => `${CDN_BASE}/file/${hash}`
export const indexUrl = (hash: string) => `${CDN_BASE}/index/${hash}`

/** A download that stays silent this long is started over; each further try is given twice the time. */
const STALLED = 10_000

/** The body of a response. The request is given up when nothing arrives for `silence` ms, however long it takes in all. */
async function download(url: string, silence: number): Promise<{ res: Response; buf?: ArrayBuffer }> {
  const ctl = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const alive = () => {
    clearTimeout(timer)
    timer = setTimeout(() => ctl.abort(new Error(`No answer from ${url}`)), silence)
  }
  try {
    alive()
    const res = await fetch(url, { signal: ctl.signal })
    if (!res.ok || !res.body) return { res, buf: res.ok ? await res.arrayBuffer() : undefined }
    const chunks: Uint8Array<ArrayBuffer>[] = []
    let size = 0
    const reader = res.body.getReader()
    for (;;) {
      alive()
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      size += value.length
    }
    if (chunks.length === 1 && chunks[0]!.byteLength === chunks[0]!.buffer.byteLength) return { res, buf: chunks[0]!.buffer }
    const all = new Uint8Array(size)
    let at = 0
    for (const c of chunks) {
      all.set(c, at)
      at += c.length
    }
    return { res, buf: all.buffer }
  } finally {
    clearTimeout(timer)
  }
}

/** Retries network errors, stalls, 429 and 5xx with backoff (honouring Retry-After) so throttling degrades gracefully. */
async function fetchRetry(url: string, attempts = 5): Promise<ArrayBuffer> {
  for (let i = 0; ; i++) {
    try {
      const { res, buf } = await download(url, STALLED * 2 ** i)
      if (buf) return buf
      if (i >= attempts - 1 || (res.status !== 429 && res.status < 500)) throw new Error(`${res.status} ${url}`)
      const wait = Number(res.headers.get('Retry-After')) * 1000 || 0
      await new Promise((r) => setTimeout(r, Math.max(wait, 400 * 2 ** i)))
    } catch (e) {
      if (i >= attempts - 1 || (e instanceof Error && /^\d{3} /.test(e.message))) throw e
      await new Promise((r) => setTimeout(r, 400 * 2 ** i))
    }
  }
}

// Everything on the CDN is addressed by content hash, so Cache Storage can keep it forever
// and repeat visits cost zero requests (the CDN itself sends max-age=0).
async function fetchCached(url: string): Promise<ArrayBuffer> {
  let cache: Cache | undefined
  try {
    cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(url)
    if (hit) return hit.arrayBuffer()
  } catch {
    cache = undefined
  }
  const buf = await fetchRetry(url)
  // Kept forever, so it has to be what the URL promises. Wrong bytes are still shown, just not remembered.
  if (await matchesUrlHash(url, buf)) cache?.put(url, new Response(buf)).catch(() => {})
  else console.warn(`Not caching ${url}: its content doesn't match the hash`)
  return buf
}

/** True unless the URL names a sha1 or sha256 (`?h=`) that the bytes don't have. */
async function matchesUrlHash(url: string, buf: ArrayBuffer): Promise<boolean> {
  const want = /[?&]h=([0-9a-f]{64}|[0-9a-f]{40})\b/.exec(url)?.[1]
  // crypto.subtle only exists on https and localhost.
  if (!want || !globalThis.crypto?.subtle) return true
  const digest = new Uint8Array(await crypto.subtle.digest(want.length === 64 ? 'SHA-256' : 'SHA-1', buf))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('') === want
}

function dedupe(url: string): Promise<ArrayBuffer> {
  let p = inflight.get(url)
  if (!p) {
    p = fetchCached(url).finally(() => inflight.delete(url))
    inflight.set(url, p)
  }
  return p
}

/** Any content-addressed URL (the hash must be part of the URL, e.g. `?h=<sha1>`), cached forever. */
export const getUrlBuffer = (url: string) => dedupe(url)

/** A URL whose content changes (an index): network first, the cached copy when offline. */
export async function getFreshBuffer(url: string): Promise<ArrayBuffer> {
  let cache: Cache | undefined
  try {
    cache = await caches.open(CACHE_NAME)
  } catch {
    cache = undefined
  }
  try {
    const buf = await fetchRetry(url, 3)
    cache?.put(url, new Response(buf)).catch(() => {})
    return buf
  } catch (e) {
    const hit = await cache?.match(url).catch(() => undefined)
    if (hit) return hit.arrayBuffer()
    throw e
  }
}

/** A URL that can change without telling (no hash in it): the browser's own HTTP cache decides how long it lasts. */
export function getPlainBuffer(url: string): Promise<ArrayBuffer> {
  let p = inflight.get(url)
  if (!p) {
    p = fetchRetry(url).finally(() => inflight.delete(url))
    inflight.set(url, p)
  }
  return p
}

export const getIndexBuffer = (hash: string) => dedupe(indexUrl(hash))
export const getFileBuffer = (hash: string) => dedupe(fileUrl(hash))
export const getFileText = async (hash: string) => new TextDecoder().decode(await getFileBuffer(hash))
export const getFileJson = async <T = unknown>(hash: string) => JSON.parse(await getFileText(hash)) as T
