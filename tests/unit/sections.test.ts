import { expect, it } from 'vitest'
import type { CategoryDef, CosmeticItem, CosmeticProvider } from '../../src/providers/types'
import { sectionsOf } from '../../src/sections'

const ITEMS = (
  [['hat', '3d', 3], ['hat', 'image', 1], ['pet', '3d', 5], ['aura', '3d', 3], ['data', 'file', 2], ['data', 'image', 1], ['badge', 'image', 2]] as [string, CosmeticItem['render'], number][]
).flatMap(([category, render, n]) => Array.from({ length: n }, (_, i): CosmeticItem => ({ id: `${category}${render}${i}`, name: 'x', category, render, fields: {} })))
const cat = (id: string, label: string, group = ''): CategoryDef => ({ id, label, group, icon: '', count: 0 })
const provider = (cats: CategoryDef[]) => ({ categories: () => cats, items: (c: string) => ITEMS.filter((i) => c === 'everything' || i.category === c) }) as unknown as CosmeticProvider

it('sorts what is drawn in 3D, flat pictures and files into sections, most items first', () => {
  const s = sectionsOf(provider([cat('everything', 'All'), cat('hat', 'Hats'), cat('pet', 'Pets'), cat('aura', 'Auras'), cat('data', 'Data'), cat('badge', 'Badges'), cat('empty', 'Empty'), cat('outfit', 'Outfit builder', 'Tools')]))
  expect(s.map((x) => [x.label, ...x.list.map((e) => `${e.id} ${e.count} ${e.title}`)])).toEqual([
    ['3D', 'everything 11 All', 'pet 5 Pets', 'aura 3 Auras', 'hat 3 Hats'],
    ['2D', 'everything-2d 4 All (2D)', 'badge 2 Badges', 'data-2d 1 Data (2D)', 'hat-2d 1 Hats (2D)'],
    ['Files', 'everything-files 2 All (Files)', 'data 2 Data'],
  ])
  expect(s[1]!.list.at(-1)).toMatchObject({ category: 'hat', render: 'image', label: 'Hats' })
})
it('leaves out a section with nothing in it', () => {
  expect(sectionsOf(provider([cat('pet', 'Pets')])).map((s) => s.label)).toEqual(['3D'])
})
