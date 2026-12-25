// The one address of an item, whatever page it is looked at on.
import { sectionsOf } from './sections'
import { itemSlugs } from './slugs'
import { PROVIDERS } from './providers/meta'
import type { CosmeticItem, CosmeticProvider } from './providers/types'

const paths = new WeakMap<CosmeticProvider, Map<string, string>>()

/** `/lunar/wings/air-wings`. Only 3D items of the public catalogs have one: files of the viewer's own mean nothing to others. */
export function itemPath(provider: CosmeticProvider, item: CosmeticItem): string | undefined {
  const own = provider.origin?.(item)
  if (own) return itemPath(own.provider, own.item)
  if (item.render !== '3d' || !PROVIDERS[provider.id] || PROVIDERS[provider.id]!.local) return undefined
  let all = paths.get(provider)
  if (!all?.has(item.id)) {
    all = new Map()
    for (const s of sectionsOf(provider))
      for (const e of s.list) {
        if (e.render !== '3d' || e.category === 'everything') continue
        for (const [id, slug] of itemSlugs(provider.items(e.category).filter((it) => it.render === '3d'))) all.set(id, `/${provider.id}/${e.slug}/${encodeURIComponent(slug)}`)
      }
    paths.set(provider, all)
  }
  return all.get(item.id)
}
