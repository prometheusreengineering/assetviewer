// Every provider together, over stand-ins for the real ones.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CategoryDef, CosmeticItem, CosmeticProvider } from '../../src/providers/types'
import { fakeModel, fakeProvider } from '../helpers/fakeProvider'

const mocks = vi.hoisted(() => ({ load: vi.fn(), dressMixed: vi.fn() }))
vi.mock('../../src/providers/index', () => ({ loadProvider: mocks.load }))
vi.mock('../../src/providers/lunar', () => ({ dressMixed: mocks.dressMixed }))

const item = (id: string, category: string, label: string, extra: Partial<CosmeticItem> = {}): CosmeticItem => ({ id, name: `${label} ${id}`, category, render: '3d', fields: { category: label }, ...extra })
const cat = (id: string, label: string, group = 'Cosmetics (3D)'): CategoryDef => ({ id, label, icon: 'pi-box', count: 0, group })

function stub(id: string, name: string, cats: CategoryDef[], items: CosmeticItem[], extra: Partial<CosmeticProvider> = {}) {
  const p = fakeProvider(items)
  Object.assign(p, {
    id,
    name,
    categories: () => [cat('everything', 'All', ''), cat('outfit', 'Outfit builder', 'Tools'), ...cats],
    items: (c: string) => (c === 'everything' ? items : items.filter((i) => i.category === c)),
    fields: () => [{ key: 'name', label: 'Name', type: 'text' }, { key: 'theme', label: 'Theme', type: 'multi', options: [id, 'both'] }],
    dressPlayer: vi.fn(async () => fakeModel()),
    stats: () => ({ items: items.length, files: 10, indexes: ['x'] }),
    ...extra,
  })
  return p
}
let stubs: Record<string, ReturnType<typeof stub>>
let all: CosmeticProvider
beforeEach(async () => {
  stubs = {
    lunar: stub('lunar', 'Lunar Client', [cat('hat', 'Hats'), cat('emotes', 'Emotes'), cat('badges', 'Badges', 'Resources (2D)')], [item('1', 'hat', 'Hats'), item('e', 'emotes', 'Emotes'), item('b', 'badges', 'Badges', { render: 'image' }), item('hidden', 'raw', 'Raw')]),
    dawn: stub('dawn', 'Dawn Client', [cat('hats', 'Hats'), cat('wings', 'Wings')], [item('1', 'hats', 'Hats'), item('w', 'wings', 'Wings')], { exclusions: async () => ['hats'] }),
    laby: stub('laby', 'Laby Client', [cat('emotes', 'Emotes', 'Emotes')], [item('e', 'emotes', 'Emotes')]),
    essential: stub('essential', 'Essential Mod', [], [], { setup: { needed: () => true } as never }),
  }
  mocks.load.mockImplementation(async (id: string) => {
    if (!stubs[id]) throw new Error('offline')
    return stubs[id]
  })
  mocks.dressMixed.mockResolvedValue(fakeModel())
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.resetModules()
  all = (await import('../../src/providers/all')).allProvider
  await all.load()
})
const get = (id: string) => all.itemById!(id)!

describe('All providers', () => {
  it('puts categories of the same name together, in menu order', () => {
    expect(all.categories().map((c) => [c.id, c.label, c.count, c.group])).toEqual([
      ['everything', 'All', 7, ''],
      ['outfit', 'Outfit builder', 0, 'Tools'],
      ['hats', 'Hats', 2, 'Cosmetics'],
      ['emotes', 'Emotes', 2, 'Cosmetics'],
      ['badges', 'Badges', 1, 'Resources'],
      ['wings', 'Wings', 1, 'Cosmetics'],
    ])
    // the same id at two providers stays two items
    expect(all.items('hats').map((i) => [i.id, i.fields.provider])).toEqual([['lunar:1', 'Lunar Client'], ['dawn:1', 'Dawn Client']])
    expect(all.items('nope')).toEqual([])
    expect(all.stats!()).toEqual({ items: 7, files: 30, indexes: [] })
  })

  it('says which providers are missing and why', () => {
    expect(all.sources!().map((s) => [s.id, s.state])).toEqual([
      ['lunar', 'ready'],
      ['dawn', 'ready'],
      ['essential', 'connect'],
      ['polyplus', 'failed'],
      ['laby', 'ready'],
      ['badlion', 'failed'],
    ])
  })

  it('picks up files connected since, and keeps the items it had', async () => {
    const before = get('lunar:1')
    Object.assign(stubs.essential!, { setup: { needed: () => false }, items: () => [item('x', 'hat', 'Hats')] })
    await all.load()
    expect(get('essential:x')).toBeTruthy()
    expect(get('lunar:1')).toBe(before)
  })

  it('fails only when no provider can be loaded', async () => {
    stubs = {}
    await expect(all.load()).rejects.toThrow('offline')
  })

  it('lists the items by name, not one provider after the other', () => {
    const names = all.items('everything').map((i) => i.name)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })))
    expect(new Set(all.items('hats').map((i) => i.fields.provider)).size).toBe(2)
  })

  it('merges fields and can filter by provider', () => {
    expect(all.fields('hats')).toEqual([
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'provider', label: 'Provider', type: 'multi', options: ['Lunar Client', 'Dawn Client'] },
      { key: 'theme', label: 'Theme', type: 'multi', options: ['both', 'dawn', 'lunar'] },
    ])
  })

  it("asks an item's own provider for everything about it", async () => {
    const it1 = get('dawn:1')
    const own = stubs.dawn!.itemById!('1')
    await all.loadModel(it1, { raw: true })
    expect(stubs.dawn!.loadModel).toHaveBeenCalledWith(own, { raw: true })
    await all.sourceFiles!(it1)
    expect(stubs.dawn!.sourceFiles).toHaveBeenCalledWith(own)
    expect(all.info!(it1)).toMatchObject({ Provider: 'Dawn Client', Name: 'Hats 1' })
    expect(await all.source!(it1)).toEqual([])
    expect(all.repeats!(it1)).toEqual({})
    stubs.dawn!.source = vi.fn(async () => [{ title: 'Index', data: { hash: 'x' } }])
    stubs.dawn!.repeats = () => ({ Name: 'Name' })
    expect(await all.source!(it1, { files: false })).toEqual([{ title: 'Index', data: { hash: 'x' } }])
    expect(stubs.dawn!.source).toHaveBeenCalledWith(own, { files: false })
    expect(all.repeats!(it1)).toEqual({ Name: 'Name' })
    expect(stubs.lunar!.loadModel).not.toHaveBeenCalled()
    // measured later, on the provider's own item
    own!.fields.width = 64
    expect(it1.fields.width).toBe(64)
    expect(own!.fields.provider).toBeUndefined()
  })

  it('adds up the progress of measuring images', async () => {
    stubs.lunar!.ensureDimensions = vi.fn(async (_l, on) => on(1, 2))
    stubs.dawn!.ensureDimensions = vi.fn(async (_l, on) => on(3, 3))
    const seen: number[][] = []
    await all.ensureDimensions!(all.items('hats'), (d, t) => seen.push([d, t]), new AbortController().signal)
    expect(seen.at(-1)).toEqual([4, 5])
  })

  it("an outfit of one provider is dressed by it; a mixed one on Lunar Client's player", async () => {
    await all.dressPlayer!([get('dawn:1'), get('dawn:w')])
    expect(stubs.dawn!.dressPlayer).toHaveBeenCalledWith([stubs.dawn!.itemById!('1'), stubs.dawn!.itemById!('w')], undefined)
    expect(mocks.dressMixed).not.toHaveBeenCalled()
    await all.dressPlayer!([get('lunar:1'), get('dawn:w')], get('lunar:e'))
    const [worn, pose] = mocks.dressMixed.mock.lastCall!
    expect(worn.map((w: { kind: string; item: CosmeticItem }) => [w.kind, w.item.id])).toEqual([['lunar', '1'], ['dawn', 'w']])
    expect(pose.id).toBe('e')
    await worn[1].load(true)
    expect(stubs.dawn!.loadModel).toHaveBeenLastCalledWith(stubs.dawn!.itemById!('w'), { raw: true, slim: true })
  })

  it("offers only Lunar Client's emotes as poses", () => {
    expect(all.poses!().map((i) => i.id)).toEqual(['lunar:e'])
  })

  it('translates what an item excludes into its own categories', async () => {
    expect(await all.exclusions!(get('dawn:w'))).toEqual(['hats'])
    expect(await all.exclusions!(get('lunar:1'))).toEqual([])
  })
})
