import type { CosmeticProvider } from '../../src/providers/types'
import { sectionsOf } from '../../src/sections'

/** Per section of the sidebar, what its All says and what its other entries add up to. */
export const allCounts = (p: CosmeticProvider) =>
  sectionsOf(p).map(({ label, list }) => {
    const all = list.find((e) => e.category === 'everything')
    return { section: `${p.name}, ${label}`, all: all?.count, sum: list.reduce((n, e) => n + (e === all ? 0 : e.count), 0) }
  })
