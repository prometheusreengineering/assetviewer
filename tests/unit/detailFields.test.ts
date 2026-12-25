import { BoxGeometry, Group, Mesh } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { detailFields, nameOfKey, readDetails, sampleOf, stageOf } from '../../src/detailFields'
import { applyView, decodeSorts, encodeSorts, matches, valueOf, type Rule } from '../../src/filtering'
import type { CosmeticItem, CosmeticProvider, FieldDef, SourceGroup } from '../../src/providers/types'

const OWN: FieldDef[] = [{ key: 'name', label: 'Name', type: 'text' }, { key: 'rarity', label: 'Rarity', type: 'multi' }]
const item = (id: string, more: Partial<CosmeticItem> = {}) => ({ id, name: `Item ${id}`, category: 'hat', render: '3d', fields: {}, ...more }) as CosmeticItem
const none = () => {}
const go = () => new AbortController().signal

/** Two items whose lists, files and models all say something. */
function setup(opts: { fail?: string } = {}) {
  const items = [item('1'), item('2')]
  const dispose = vi.fn()
  const source = vi.fn(async (it: CosmeticItem, o?: { files?: boolean }): Promise<SourceGroup[]> => {
    if (it.id === opts.fail) throw new Error('gone')
    return [
      { title: 'Catalog', data: { price: Number(it.id) * 100, 'Size (bytes)': String(Number(it.id) * 9), tags: ['A', `T${it.id}`], live: it.id === '1', added: `2024-0${it.id}-01T00:00:00Z`, variants: [{ name: 'Red' }, { name: 'Blue' }], empty: '' } },
      ...(o?.files === false ? [] : [{ title: `Inside ${it.id}.gek.json`, kind: 'Inside .gek.json', data: { bone: it.id === '1' ? 'HEAD' : 'BODY' }, deep: true }]),
    ]
  })
  const loadModel = vi.fn(async (it: CosmeticItem) => {
    const object = new Group()
    for (let i = 0; i < Number(it.id); i++) object.add(new Mesh(new BoxGeometry(1, 1, 1)))
    return { object, frames: 1, states: ['idle'], files: [], dispose }
  })
  const p = { id: 'x', source, loadModel, info: () => ({ Rarity: 'Epic', 'Drawn as': 'Its own model', Repeated: 'x' }), repeats: () => ({ Repeated: 'Tags' }) } as unknown as CosmeticProvider
  return { items, p, source, loadModel, dispose }
}
const by = (fields: FieldDef[], key: string) => fields.find((f) => f.key === key)

describe('details as fields', () => {
  it('the lists: one field per row, typed by its values', async () => {
    const { items, p, source } = setup()
    await readDetails(p, items, 'lists', none, go())
    expect(source).toHaveBeenCalledWith(items[0], { files: false })
    const f = detailFields(items, OWN)
    expect(by(f, 'l|Catalog|Price')).toMatchObject({ type: 'number', label: 'Price', group: 'Catalog' })
    expect(by(f, 'l|Catalog|Size (bytes)')!.type).toBe('number')
    expect(by(f, 'l|Catalog|Live')!.type).toBe('bool')
    expect(by(f, 'l|Catalog|Added')!.type).toBe('date')
    expect(by(f, 'l|Catalog|Tags')).toMatchObject({ type: 'multi', options: ['A', 'T1', 'T2'] })
    // One field however many variants an item has.
    expect(by(f, 'l|Catalog|Variants · Name')!.options).toEqual(['Blue', 'Red'])
    expect(by(f, 'l|Catalog|Empty')).toBeUndefined()
    // Neither what has a field already nor what the provider's own row says.
    expect(f.filter((x) => x.group === 'Added by Asset Viewer' && x.key.startsWith('l|')).map((x) => x.label)).toEqual(['Drawn as'])
    expect(f.some((x) => x.key.startsWith('f|'))).toBe(false)
  })

  it('files are text until every item is read, then a list to pick from', async () => {
    const { items, p } = setup()
    const key = 'f|Inside .gek.json|Bone'
    await readDetails(p, [items[0]!], 'files', none, go())
    expect(by(detailFields(items, OWN), key)).toMatchObject({ type: 'text', lazy: true })
    const rule: Rule = { id: 1, field: key, op: 'contains', value: 'hea' }
    await readDetails(p, items, 'files', none, go())
    const def = by(detailFields(items, OWN), key)!
    expect(def).toMatchObject({ type: 'multi', options: ['BODY', 'HEAD'] })
    // A condition typed before that still means the same.
    expect(items.map((it) => matches(it, rule, def.type))).toEqual([true, false])
  })

  it('models: offered before any is loaded, then sortable', async () => {
    const { items, p, loadModel, dispose } = setup()
    const key = 'm|Added by Asset Viewer|Triangles'
    expect(by(detailFields(items, OWN), key)).toMatchObject({ type: 'number', lazy: true })
    await readDetails(p, items, 'models', none, go())
    expect(items.map((it) => valueOf(it, key))).toEqual([12, 24])
    expect(dispose).toHaveBeenCalledTimes(2)
    expect(applyView(items, '', [], [{ field: key, dir: 'desc' }], detailFields(items, OWN)).map((i) => i.id)).toEqual(['2', '1'])
    await readDetails(p, items, 'models', none, go())
    expect(loadModel).toHaveBeenCalledTimes(2)
    // Pictures have no model to load or to offer fields for.
    const flat = item('9', { render: 'image' as CosmeticItem['render'] })
    await readDetails(p, [flat], 'models', none, go())
    expect(loadModel).toHaveBeenCalledTimes(2)
    expect(detailFields([flat], OWN)).toEqual([])
  })

  it('a failed item has no value, counts as done and is tried again; a cancel stops', async () => {
    const { items, p, source } = setup({ fail: '1' })
    const progress = vi.fn()
    await readDetails(p, items, 'lists', progress, go())
    expect(progress).toHaveBeenLastCalledWith(2, 2)
    expect(valueOf(items[0]!, 'l|Catalog|Price')).toBeUndefined()
    source.mockClear()
    await readDetails(p, items, 'lists', none, go())
    expect(source).toHaveBeenCalledTimes(1)
    source.mockClear()
    await readDetails(p, setup().items, 'lists', none, AbortSignal.abort())
    expect(source).not.toHaveBeenCalled()
  })

  it('keys say what to read, and survive a link', () => {
    expect([stageOf('l|A|B'), stageOf('f|A|B'), stageOf('m|A|B'), stageOf('name')]).toEqual(['lists', 'files', 'models', undefined])
    expect([nameOfKey('f|Inside .gek.json|Bone'), nameOfKey('size')]).toEqual(['Bone', 'size'])
    const sorts = [{ field: 'l|Lunar Client: Catalog|A, 100% B', dir: 'desc' as const }, { field: 'size', dir: 'asc' as const }]
    expect(decodeSorts(encodeSorts(sorts))).toEqual(sorts)
    expect(encodeSorts([sorts[1]!])).toBe('size:asc')
    expect(() => decodeSorts('%E0%A4%A:asc')).not.toThrow()
  })

  it('a sample is spread over the page', () => {
    const many = Array.from({ length: 300 }, (_, i) => item(String(i)))
    expect(sampleOf(many)).toHaveLength(30)
    expect(sampleOf(many)[29]!.id).toBe('290')
    expect(sampleOf(many.slice(0, 4))).toHaveLength(4)
  })
})
