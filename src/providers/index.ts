import { shallowReactive } from 'vue'
import { lazy } from '../lazy'
import { prepareCatalog } from './catalogs'
import { describe, PROVIDERS } from './meta'
import type { CosmeticProvider } from './types'

// Each provider's code (and three.js with it) is its own download, fetched when its page opens.
const loaders: Record<string, () => Promise<CosmeticProvider>> = {
  all: () => import('./all').then((m) => m.allProvider),
  lunar: () => import('./lunar').then((m) => m.lunarProvider),
  dawn: () => import('./dawn').then((m) => m.dawnProvider),
  essential: () => import('./essential').then((m) => m.essentialProvider),
  polyplus: () => import('./polyplus').then((m) => m.polyplusProvider),
  laby: () => import('./laby').then((m) => m.labyProvider),
  badlion: () => import('./badlion').then((m) => m.badlionProvider),
}

/** Stands in until the provider's code is there: it has a name and no items. */
function placeholder(id: string): CosmeticProvider {
  const missing = () => Promise.reject(new Error(`${PROVIDERS[id]!.name} hasn't loaded yet`))
  return { ...describe(id), available: true, load: missing, categories: () => [], fields: () => [], items: () => [], imageUrl: missing, loadModel: missing }
}

export const providers: Record<string, CosmeticProvider> = shallowReactive(Object.fromEntries(Object.keys(PROVIDERS).map((id) => [id, placeholder(id)])))

const loaded = new Map<string, Promise<CosmeticProvider>>()

/** Fetches a provider's code and puts it into `providers`. */
export function loadProvider(id: string): Promise<CosmeticProvider> {
  let p = loaded.get(id)
  if (!p) {
    // The catalog takes a worker and the network, so it needn't wait for the code that shows it.
    prepareCatalog(id)
    p = loaders[id]!().then((provider) => (providers[id] = provider))
    p.catch(() => loaded.delete(id))
    loaded.set(id, p)
  }
  return p
}

/** The same, for a page that can't go on without it. */
export const needProvider = (id: string) => lazy(() => loadProvider(id))()
