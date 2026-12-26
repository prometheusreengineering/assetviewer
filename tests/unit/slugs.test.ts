import { describe, expect, it } from 'vitest'
import { categoryText, flatText, itemText, outfitText } from '../../src/pageText'
import { itemSlugs, slugify } from '../../src/slugs'

describe('readable addresses', () => {
  it('slugify', () => {
    expect(slugify('Air Wings (Blue)')).toBe('air-wings-blue')
    expect(slugify("Santa's Été  Hat!")).toBe('santas-ete-hat')
    expect(slugify('★')).toBe('')
  })
  it('the same name twice gets two addresses, whatever order the items come in', () => {
    const items = [
      { id: 'b', name: 'Crown' },
      { id: 'a', name: 'crown' },
      { id: 'c', name: '★' },
    ]
    const slugs = itemSlugs(items)
    expect(slugs.get('a')).toBe('crown')
    expect(slugs.get('b')).toMatch(/^crown-[a-z0-9]+$/)
    expect(slugs.get('c')).toBe('c')
    expect(itemSlugs([...items].reverse())).toEqual(slugs)
  })
})

describe('page texts', () => {
  it('read as sentences', () => {
    expect(categoryText('Lunar Client', 'Back', 1200)).toEqual({ title: 'Lunar Client back cosmetics', description: '1,200 back cosmetics to view in 3D, try on and download.' })
    expect(flatText('Lunar Client', 'All (Files)', 658, 'file')).toEqual({ title: 'Lunar Client files', description: '658 files to view and download.' })
    expect(flatText(undefined, 'All (2D)', 376, 'image').title).toBe('Minecraft pictures')
    expect(flatText('Lunar Client', 'Hats (2D)', 1, 'image')).toEqual({ title: 'Lunar Client 2D hats', description: '1 picture to view and download.' })
    expect(flatText('Lunar Client', 'Badges', 49, 'image').title).toBe('Lunar Client badges')
    expect(itemText('Lunar Client', 'Hats', 'Crown').title).toBe('Crown, Lunar Client hat')
    expect(itemText('Lunar Client', 'Wings', 'Air').title).toBe('Air, Lunar Client wings')
    expect(itemText('Lunar Client', 'Emotes', 'Bow').description).toContain('Watch the Bow emote')
    expect(outfitText('Lunar Client', ['A', 'B', 'C', 'D', 'E']).title).toBe('An outfit with A, B, C and 2 more')
    expect(outfitText(undefined, []).title).toBe('Minecraft outfit builder')
  })
})
