// Which pages a client has and which items are on them, as the app does it. Used to write the pages (cards.ts, seo.mjs)
// and to see whether the live site lacks some (scripts/new-items.mjs), so it must run in Node too.
import type { CosmeticProvider } from '../../src/providers/types'
import { sectionsOf } from '../../src/sections'
import { itemPath } from '../../src/share'
import { itemSlugs } from '../../src/slugs'

export function pagesOf(p: CosmeticProvider) {
  const pages = []
  for (const s of sectionsOf(p))
    for (const e of s.list) {
      const items = e.render !== '3d' || e.category === 'everything' ? [] : p.items(e.category).filter((it) => it.render === '3d')
      // The pages of All providers show other clients' items, whose own pages are elsewhere.
      const slugs = p.id === 'all' ? undefined : itemSlugs(items)
      pages.push({
        id: e.id,
        slug: e.slug,
        label: e.title,
        count: e.count,
        flat: e.render === '3d' ? undefined : e.render,
        items: items.map((it) => ({ id: it.id, slug: slugs?.get(it.id) ?? '', path: itemPath(p, it)!, name: it.name, facts: slugs ? (p.info?.(it) ?? {}) : {} })),
      })
    }
  return pages
}
