// The one address of an item, whatever page it is looked at on.
import { sectionsOf } from './sections'
import { hashOf, itemSlugs } from './slugs'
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

/** Of several items with one name, search engines are told of the first (as by the pages scripts/seo.mjs makes). */
export function canonicalPath(provider: CosmeticProvider, item: CosmeticItem): string | undefined {
  const own = provider.origin?.(item)
  if (own) return canonicalPath(own.provider, own.item)
  const path = itemPath(provider, item)
  const more = `-${hashOf(item.id).toString(36)}`
  return path?.endsWith(more) ? path.slice(0, -more.length) : path
}
