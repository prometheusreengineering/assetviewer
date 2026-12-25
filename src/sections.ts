// The sidebar's sections: what is a 3D model, what is a flat picture, and what is neither. An item goes by how it is
// drawn, not by its category, so a category with both has an entry in both.
import { slugify } from './slugs'
import type { CategoryDef, CosmeticItem, CosmeticProvider } from './providers/types'

type Render = CosmeticItem['render']
const EVERYTHING = 'everything'
const KINDS: { render: Render; id: string; label: string }[] = [
  { render: '3d', id: '3d', label: '3D' },
  { render: 'image', id: '2d', label: '2D' },
  { render: 'file', id: 'files', label: 'Files' },
]

export interface Entry extends CategoryDef {
  /** The provider's own category, and which of its items this entry has. */
  category: string
  render: Render
  /** Its part of the address: `hats` where the provider's own id is `hat` (which leads there too). */
  slug: string
  /** What its page is called. */
  title: string
}
export interface Section {
  id: string
  label: string
  /** Most items first. */
  list: Entry[]
}

/** The kind most of a category is keeps the plain address (`/lunar/hats`); the others add theirs (`/lunar/hats-2d`). */
export function sectionsOf(p: CosmeticProvider): Section[] {
  const sections: Section[] = KINDS.map(({ id, label }) => ({ id, label, list: [] }))
  const taken = new Set(['outfit', 'home'])
  const slugOf = (id: string, title: string) => {
    const slug = [id.startsWith(EVERYTHING) ? id : slugify(title), slugify(id)].find((s) => s && !taken.has(s)) ?? id
    taken.add(slug)
    return slug
  }
  for (const c of p.categories()) {
    // The outfit has a row of its own.
    if (c.group === 'Tools') continue
    const counts = KINDS.map(() => 0)
    for (const it of p.items(c.id)) counts[KINDS.findIndex((k) => k.render === it.render)]!++
    const main = c.id === EVERYTHING ? counts.findIndex(Boolean) : counts.indexOf(Math.max(...counts))
    KINDS.forEach((k, i) => {
      if (!counts[i]) return
      const id = i === main ? c.id : `${c.id}-${k.id}`
      const title = i === main ? c.label : `${c.label} (${k.label})`
      sections[i]!.list.push({ ...c, id, slug: slugOf(id, title), count: counts[i]!, category: c.id, render: k.render, title })
    })
  }
  for (const s of sections) s.list.sort((a, b) => Number(b.category === EVERYTHING) - Number(a.category === EVERYTHING) || b.count - a.count || a.label.localeCompare(b.label))
  return sections.filter((s) => s.list.length)
}
