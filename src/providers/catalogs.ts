import type { CatalogId, CatalogOf } from './builders'

type Answer = { id: CatalogId; catalog?: unknown; error?: string }

const here = async (id: CatalogId) => (await import('./builders')).builders[id]()

/** One worker per catalog, gone once it has answered. Without workers the page builds the catalog itself. */
function build(id: CatalogId): Promise<unknown> {
  if (typeof Worker === 'undefined') return here(id)
  return new Promise((resolve, reject) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('./catalog.worker.ts', import.meta.url), { type: 'module' })
    } catch {
      return resolve(here(id))
    }
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      worker.terminate()
      if (data.error !== undefined) reject(new Error(data.error))
      else resolve(data.catalog)
    }
    // The worker itself didn't start.
    worker.onerror = () => {
      worker.terminate()
      resolve(here(id))
    }
    worker.postMessage(id)
  })
}

const prepared = new Map<string, Promise<unknown>>()
const PUBLIC = new Set<string>(['lunar', 'dawn', 'laby', 'polyplus'] satisfies CatalogId[])

/** Starts on a catalog that is about to be needed. */
export function prepareCatalog(id: string) {
  if (!PUBLIC.has(id) || prepared.has(id)) return
  const p = build(id as CatalogId)
  p.catch(() => {}) // whoever takes it hears about it
  prepared.set(id, p)
}

/** The catalog, once: taking it again builds a fresh one. */
export function takeCatalog<K extends CatalogId>(id: K): Promise<CatalogOf<K>> {
  prepareCatalog(id)
  const p = prepared.get(id)!
  prepared.delete(id)
  return p as Promise<CatalogOf<K>>
}
