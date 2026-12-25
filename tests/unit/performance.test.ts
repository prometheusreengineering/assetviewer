// Speed limits, far above what these take, so only a change in how the work grows trips them.
import { describe, expect, it, vi } from 'vitest'
import { applyView } from '../../src/filtering'
import { ModelCache } from '../../src/modelCache'
import { createQueue } from '../../src/queue'
import type { CosmeticItem, FieldDef, LoadedModel } from '../../src/providers/types'

const ITEMS: CosmeticItem[] = Array.from({ length: 20_000 }, (_, i) => ({ id: String(i), name: `Item ${(i * 7919) % 20_000}`, category: 'hat', render: '3d', fields: { size: i % 100, tags: [`t${i % 7}`] } }))
const DEFS: FieldDef[] = [
  { key: 'name', label: 'Name', type: 'text' },
  { key: 'size', label: 'Size', type: 'number' },
  { key: 'tags', label: 'Tags', type: 'multi' },
]
const time = (f: () => void) => {
  const t = performance.now()
  f()
  return performance.now() - t
}

describe('search, filter and sort of 20,000 items', () => {
  it('without anything to do it hands the same list back', () => expect(applyView(ITEMS, '', [], [], DEFS)).toBe(ITEMS))
  it('searches and filters well within a frame or two', () => {
    expect(time(() => applyView(ITEMS, 'item 1', [{ id: 1, field: 'tags', op: 'any', value: ['t1'] }], [], DEFS))).toBeLessThan(150)
  })
  it('sorts by name and number', () => {
    let out: CosmeticItem[] = []
    expect(time(() => (out = applyView(ITEMS, '', [], [{ field: 'size', dir: 'desc' }, { field: 'name', dir: 'asc' }], DEFS)))).toBeLessThan(1500)
    expect(out[0]!.fields.size).toBe(99)
  })
})

describe('createQueue priorities', () => {
  it('starts the most urgent waiting task when a place frees up', async () => {
    const run = createQueue(1)
    const order: string[] = []
    let free!: () => void
    const first = run(() => new Promise<void>((r) => (free = r)))
    let far = 1
    const rest = [run(async () => void order.push('a'), () => far), run(async () => void order.push('b'), () => 5), run(async () => void order.push('c'), () => 2)]
    // asked when the place frees up, not when queued: "a" has scrolled away meanwhile
    far = 9
    free()
    await Promise.all([first, ...rest])
    expect(order).toEqual(['c', 'b', 'a'])
  })
})

describe('ModelCache', () => {
  const model = () => ({ dispose: vi.fn() }) as unknown as LoadedModel
  it('hands a model back once and drops the oldest when full', () => {
    const c = new ModelCache(2)
    const [a, b, d] = [model(), model(), model()]
    c.keep('a', a)
    c.keep('b', b)
    expect(c.take('a')).toBe(a)
    expect(c.take('a')).toBeUndefined()
    c.keep('a', a)
    c.keep('d', d)
    expect(b.dispose).toHaveBeenCalled()
    expect(a.dispose).not.toHaveBeenCalled()
  })
  it('after closing it keeps nothing', () => {
    const c = new ModelCache()
    const [a, b] = [model(), model()]
    c.keep('a', a)
    c.close()
    c.keep('b', b)
    expect(a.dispose).toHaveBeenCalled()
    expect(b.dispose).toHaveBeenCalled()
  })
})
