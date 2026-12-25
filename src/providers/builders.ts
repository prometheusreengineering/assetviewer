import { loadDawnCatalog } from './dawn/catalog'
import { loadLabyCatalog } from './laby/catalog'
import { loadLunarCatalog } from './lunar/catalog'
import { enrich } from './lunar/labels'
import { loadPolyCatalog } from './polyplus/catalog'

/** How each public provider's catalog is made: plain data, so a worker can do it and post the result. */
export const builders = {
  lunar: async () => {
    const c = await loadLunarCatalog()
    enrich(c)
    return c
  },
  dawn: loadDawnCatalog,
  laby: loadLabyCatalog,
  polyplus: loadPolyCatalog,
}
export type CatalogId = keyof typeof builders
export type CatalogOf<K extends CatalogId> = Awaited<ReturnType<(typeof builders)[K]>>
