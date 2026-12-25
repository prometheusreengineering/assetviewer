// The sidebar's sections: what is a 3D model, what is a flat picture, and what is neither. An item goes by how it is
// drawn, not by its category, so a category with both has an entry in both.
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
  /** What its page is called. */
  title: string
}
export interface Section {
  id: string
  label: string
  /** Most items first. */
  list: Entry[]
}

/** The kind most of a category is keeps the plain address (`/lunar/hat`); the others add theirs (`/lunar/hat-2d`). */
export function sectionsOf(p: CosmeticProvider): Section[] {
  const sections: Section[] = KINDS.map(({ id, label }) => ({ id, label, list: [] }))
  for (const c of p.categories()) {
    // The outfit has a row of its own.
    if (c.group === 'Tools') continue
    const counts = KINDS.map(() => 0)
    for (const it of p.items(c.id)) counts[KINDS.findIndex((k) => k.render === it.render)]!++
    const main = c.id === EVERYTHING ? counts.findIndex(Boolean) : counts.indexOf(Math.max(...counts))
    KINDS.forEach((k, i) => {
      if (!counts[i]) return
      sections[i]!.list.push({ ...c, id: i === main ? c.id : `${c.id}-${k.id}`, count: counts[i]!, category: c.id, render: k.render, title: i === main ? c.label : `${c.label} (${k.label})` })
    })
  }
  for (const s of sections) s.list.sort((a, b) => Number(b.category === EVERYTHING) - Number(a.category === EVERYTHING) || b.count - a.count || a.label.localeCompare(b.label))
  return sections.filter((s) => s.list.length)
}
