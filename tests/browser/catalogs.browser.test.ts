// The catalogs come from a real module worker, and are what the page itself would have built.
import { afterEach, expect, it, vi } from 'vitest'
import { builders } from '../../src/providers/builders'
import { takeCatalog } from '../../src/providers/catalogs'

afterEach(() => vi.unstubAllGlobals())

it.each(['lunar', 'dawn'] as const)('%s: the worker builds the same catalog as the page', async (id) => {
  const made: Worker[] = []
  const Real = Worker
  vi.stubGlobal('Worker', class extends Real {
    constructor(...args: ConstructorParameters<typeof Worker>) {
      super(...args)
      made.push(this)
    }
  })
  const failed = vi.fn()
  const ours = takeCatalog(id)
  made[0]!.addEventListener('error', failed)
  const [a, b] = await Promise.all([ours, builders[id]()])
  expect(made).toHaveLength(1)
  expect(failed).not.toHaveBeenCalled()
  expect(a.entries.length).toBeGreaterThan(100)
  expect(a.entries).toEqual(b.entries)
  expect(a.files).toEqual(b.files)
})

it('a worker that cannot start leaves the work to the page', async () => {
  vi.stubGlobal('Worker', class {
    constructor() {
      throw new Error('blocked')
    }
  })
  expect((await takeCatalog('lunar')).entries.length).toBeGreaterThan(100)
})
