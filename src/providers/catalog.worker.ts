// Builds the catalogs off the main thread (thousands of entries out of several MB of text and JSON).
import { createStore, get, set } from 'idb-keyval'
import { LUNAR_INDEXES } from '../config'
import { builders, type CatalogId } from './builders'

/**
 * Lunar Client's catalog only depends on its index hashes and on this code (whose file name has a hash too), so
 * the finished one is kept for the next visit. The others' indexes change without telling.
 */
async function lunar() {
  if (import.meta.env.DEV) return builders.lunar()
  const key = [...LUNAR_INDEXES, self.location.pathname].join()
  let store
  try {
    store = createStore('assetviewer-catalogs', 'catalogs')
    const kept = await get<{ key: string; catalog: unknown }>('lunar', store)
    if (kept?.key === key) return kept.catalog
  } catch {
    store = undefined // no storage (private window)
  }
  const catalog = await builders.lunar()
  if (store) set('lunar', { key, catalog }, store).catch(() => {})
  return catalog
}

self.onmessage = async ({ data: id }: MessageEvent<CatalogId>) => {
  try {
    self.postMessage({ id, catalog: await (id === 'lunar' ? lunar() : builders[id]()) })
  } catch (e) {
    self.postMessage({ id, error: e instanceof Error ? e.message : String(e) })
  }
}
