// Readable addresses: /lunar/wings/air-wings. The build that writes the pages for search engines (scripts/seo) makes the
// same ones from the same catalog, so nothing here may depend on more than what an item says about itself.

/** "Air Wings (Blue)" -> "air-wings-blue". */
export const slugify = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')

/** A short, stable number for a text (FNV-1a). */
export function hashOf(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/**
 * Item id -> its address on a page. Of items with the same name the first has the plain one, and the others add
 * something of their id: ordered by id, so a new item seldom changes what is there.
 */
export function itemSlugs(items: { id: string; name: string }[]): Map<string, string> {
  const taken = new Set<string>()
  const slugs = new Map<string, string>()
  for (const { id, name } of [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    let slug = slugify(name) || slugify(id) || 'item'
    if (taken.has(slug)) slug += `-${hashOf(id).toString(36)}`
    taken.add(slug)
    slugs.set(id, slug)
  }
  return slugs
}
