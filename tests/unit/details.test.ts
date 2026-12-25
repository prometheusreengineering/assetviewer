import { BoxGeometry, Group, Mesh } from 'three'
import { describe, expect, it } from 'vitest'
import { labelOf, modelRows, rowsOf } from '../../src/details'
import type { LoadedModel } from '../../src/providers/types'

describe('labels', () => {
  it.each([
    ['id', 'ID'],
    ['releasedAt', 'Released at'],
    ['cover_url', 'Cover URL'],
    ['flipUVs', 'Flip UVs'],
    ['hasModel', 'Has model'],
    ['sha256', 'SHA-256'],
    ['en_us', 'En us'],
    ['THEME_BUG', 'THEME_BUG'],
    ['lunar:cosmetics/a.webp', 'lunar:cosmetics/a.webp'],
    ['Size (bytes)', 'Size (bytes)'],
  ])('%s -> %s', (key, label) => expect(labelOf(key)).toBe(label))
})

describe('rows of raw data', () => {
  it('shows every field, also the empty ones', () => {
    expect(rowsOf({ id: 1, name: '', on: false, off: true, none: null, tags: ['A', 'B'], nothing: [], empty: {} })).toEqual([
      ['ID', '1'],
      ['Name', 'None'],
      ['On', 'No'],
      ['Off', 'Yes'],
      ['None', 'None'],
      ['Tags', 'A, B'],
      ['Nothing', 'None'],
      ['Empty', 'None'],
    ])
  })
  it('nested values carry the way to them', () => {
    expect(rowsOf({ variants: [{ name: 'Red' }, { name: 'Blue', size: { x: 1 } }] })).toEqual([
      ['Variants 1 · Name', 'Red'],
      ['Variants 2 · Name', 'Blue'],
      ['Variants 2 · Size · X', '1'],
    ])
    expect(rowsOf([{ type: 'A' }, { type: 'B' }])).toEqual([['1 · Type', 'A'], ['2 · Type', 'B']])
  })
  it('plain values, and nothing at all', () => {
    expect(rowsOf('x')).toEqual([['Value', 'x']])
    expect(rowsOf([])).toEqual([['Value', 'None']])
    expect(rowsOf({})).toEqual([])
  })
})

it('what the loaded model adds', () => {
  const object = new Group().add(new Mesh(new BoxGeometry(1, 1, 1)), new Mesh(new BoxGeometry(1, 1, 1).toNonIndexed()))
  const model = { object, frames: 4, states: ['idle', 'moving'], files: [{ name: 'a.json', data: new Uint8Array(1000) }, { name: 'a.png', data: new Uint8Array(48) }], variants: ['Red', 'Blue'], sides: ['left'], timeline: { duration: 2.004 }, hasSound: true } as unknown as LoadedModel
  expect(Object.fromEntries(modelRows(model))).toEqual({
    Triangles: '24',
    'Texture frames': '4',
    Animations: 'idle, moving',
    'Plays for': '2 s',
    'Color variants': 'Red, Blue',
    Sounds: 'Yes',
    Files: 'a.json, a.png',
    'Files together': '1.02 KB',
  })
})
