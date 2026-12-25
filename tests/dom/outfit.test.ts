import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeOutfit, outfitSlots, parseOutfit, posesOf, useOutfit } from '../../src/outfit'
import type { CosmeticItem } from '../../src/providers/types'
import { fakeModel, fakeProvider } from '../helpers/fakeProvider'

const make = (id: string, category: string, render: '3d' | 'image' = '3d'): CosmeticItem => ({ id, name: id.toUpperCase(), category, render, fields: {} })
const ITEMS = [make('h1', 'hat'), make('h2', 'hat'), make('c1', 'cloak'), make('b1', 'badge', 'image'), make('e1', 'emotes')]
const provider = () => {
  const p = fakeProvider(ITEMS)
  p.dressPlayer = vi.fn(async () => fakeModel())
  p.categories = () => [
    { id: 'hat', label: 'Hats', icon: '', count: 2, group: 'Cosmetics (3D)' },
    { id: 'cloak', label: 'Cloaks', icon: '', count: 1, group: 'Cosmetics (3D)' },
    { id: 'emotes', label: 'Emotes', icon: '', count: 1, group: 'Cosmetics (3D)' },
    { id: 'badge', label: 'Badges', icon: '', count: 1, group: 'Resources' },
  ]
  return p
}
const saved = () => JSON.parse(localStorage.getItem('assetviewer.outfit') ?? '{}')
beforeEach(() => localStorage.clear())

describe('outfit links', () => {
  it('round trip, also for ids that contain a colon', () => {
    const o = { hats: 'lunar:1', cloaks: 'dawn:a/b' }
    expect(parseOutfit(encodeOutfit(o))).toEqual(o)
    expect(parseOutfit('hat,:x,cloak:c1')).toEqual({ cloak: 'c1' })
    expect(parseOutfit(undefined)).toEqual({})
  })
})

describe('useOutfit', () => {
  it('is one state per provider, saved with every change', async () => {
    const p = provider()
    const look = useOutfit(p)
    expect(useOutfit(p)).toBe(look)
    await look.wear(ITEMS[0]!)
    await look.wear(ITEMS[1]!)
    expect(look.outfit.value).toEqual({ hat: 'h2' })
    expect([...look.wornIds.value]).toEqual(['h2'])
    look.setEmote('e1')
    expect(saved()).toEqual({ o: 'hat:h2', e: 'e1' })
    await look.toggle(ITEMS[1]!)
    expect(look.worn.value).toEqual([])
    expect(saved()).toEqual({ e: 'e1' })
  })

  it('knows what can be worn', () => {
    const p = provider()
    expect(outfitSlots(p).map((c) => c.id)).toEqual(['hat', 'cloak'])
    expect(ITEMS.filter(useOutfit(p).canWear).map((i) => i.id)).toEqual(['h1', 'h2', 'c1'])
    expect(posesOf(p).map((i) => i.id)).toEqual(['e1'])
    expect(posesOf({ ...p, emoteCategory: null })).toEqual([])
    expect(useOutfit(fakeProvider(ITEMS)).canWear(ITEMS[0]!)).toBe(false)
  })

  it('takes off what the new item excludes and says so', async () => {
    const p = provider()
    p.exclusions = async (it: CosmeticItem) => (it.category === 'cloak' ? ['hat'] : [])
    const look = useOutfit(p)
    await look.wear(ITEMS[0]!)
    await look.wear(ITEMS[2]!)
    expect(look.outfit.value).toEqual({ cloak: 'c1' })
    expect(look.note.value).toBe("Took off H1 (can't be worn with C1)")
    await look.setAll({ hat: 'h1', cloak: 'c1' }, ['hat'])
    expect(look.outfit.value).toEqual({ hat: 'h1' })
    expect(look.note.value).toMatch(/^Left out C1/)
  })

  it('the last of several quick changes wins', async () => {
    const p = provider()
    let first!: (v: string[]) => void
    p.exclusions = vi.fn().mockReturnValueOnce(new Promise<string[]>((r) => (first = r))).mockResolvedValue([])
    const look = useOutfit(p)
    const slow = look.wear(ITEMS[0]!)
    await look.wear(ITEMS[1]!)
    first([])
    await slow
    expect(look.outfit.value).toEqual({ hat: 'h2' })
  })

  it("someone's link is shown without being saved", async () => {
    const look = useOutfit(provider())
    await look.wear(ITEMS[0]!)
    look.show({ cloak: 'c1' }, null)
    expect(look.worn.value.map((i) => i.id)).toEqual(['c1'])
    expect(saved()).toEqual({ o: 'hat:h1' })
    look.reload()
    expect(look.worn.value.map((i) => i.id)).toEqual(['h1'])
  })
})
