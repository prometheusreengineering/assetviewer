import { strToU8, zipSync } from 'fflate'
import { Box3, Mesh, Vector3, type MeshLambertMaterial, type Object3D } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { glowOf, polyplusProvider as pp, readBundle } from '../../src/providers/polyplus'
import { buildPolyCatalog } from '../../src/providers/polyplus/catalog'
import { png } from '../fixtures/images'
import { LUNAR_FULL } from '../fixtures/lunar'
import { installBitmapStubs } from '../helpers/bitmaps'
import { installCdn } from '../helpers/cdnMock'
import { installUrls } from '../helpers/urlMock'

const CDN = 'https://files.example/'
const cube = (origin: number[], size: number[]) => ({ origin, size, uv: [0, 0] })
const geo = (bones: object[], w = 16, h = 16) => ({ 'minecraft:geometry': [{ description: { texture_width: w, texture_height: h }, bones }] })
const bundle = (files: Record<string, object | Uint8Array>) => zipSync(Object.fromEntries(Object.entries(files).map(([n, f]) => [n, f instanceof Uint8Array ? f : strToU8(JSON.stringify(f))])))
const spin = { animations: { 'animation.model.new': { loop: true, animation_length: 2, bones: { brim: { rotation: { '0.0': [0, 0, 0], '1.0': [0, 90, 0] } } } } } }

const FILES = {
  [`${CDN}hat.zip`]: bundle({ 'hat/hat.geo.json': geo([{ name: 'brim', pivot: [0, 32, 0], cubes: [cube([-4, 32, -4], [8, 2, 8])] }]), 'hat/hat.animation.json': spin, 'hat/hat.png': png(16, 64), '__MACOSX/hat/._hat.png': strToU8('junk') }),
  [`${CDN}hat-slim.zip`]: bundle({ 'hat.geo.json': geo([{ name: 'thin', cubes: [cube([0, 32, 0], [1, 1, 1])] }]), 'hat.png': png(16, 16) }),
  [`${CDN}hat-red.zip`]: bundle({ 'hat.geo.json': geo([{ name: 'red.glow15', cubes: [cube([0, 32, 0], [2, 2, 2])] }]), 'hat.png': png(16, 16) }),
  [`${CDN}boots.zip`]: bundle({ 'boots.geo.json': geo([{ name: 'l', cubes: [cube([0.1, 0, -2], [4, 4, 4])] }, { name: 'r', cubes: [cube([-4.1, 0, -2], [4, 4, 4])] }]), 'boots.png': png(16, 16) }),
  [`${CDN}wings.zip`]: bundle({ 'w.geo.json': geo([{ name: 'wing', cubes: [{ origin: [0, 16, 2], size: [32, 16, 0], uv: { north: { uv: [0, 0], uv_size: [32, 16] } } }] }], 128, 128), 'w.png': png(32, 64) }),
  [`${CDN}cape.png`]: png(64, 32),
  [`${CDN}cry.zip`]: bundle({
    'cry.animation.json': { animations: { cry: { animation_length: 2, bones: { head: { position: [0, 4, 0] }, body: { rotation: [90, 0, 0] }, tears: { position: [0, -2, 0] } } } } },
    'cry.geo.json': geo([{ name: 'head', pivot: [0, 31, 0] }, { name: 'tears', parent: 'head', pivot: [0, 26, -4], cubes: [cube([-1, 25, -5], [2, 2, 0])] }]),
    'cry.png': png(16, 16),
  }),
  [`${CDN}still.zip`]: bundle({ 'readme.txt': strToU8('x') }),
}
const v = (id: number, name: string, file: string, extra = {}) => ({ id, name, url: CDN + file, cover_url: `${CDN}cover${id}.png`, hash: 'f'.repeat(64), allowed_slots: ['hat'], ...extra })
const API = {
  cosmetics: [
    { id: 1, type: 'hat', name: 'Test Hat', variants: [v(10, 'Blue', 'hat.zip', { model: 'wide' }), v(11, 'Blue', 'hat-slim.zip', { model: 'slim' }), v(12, 'Red', 'hat-red.zip'), v(13, 'Red', 'hat-red.zip')] },
    { id: 2, type: 'boots', name: 'Test Boots', variants: [v(20, 'Boots', 'boots.zip', { allowed_slots: ['boots'] })] },
    { id: 3, type: 'cape', name: 'A Cape', variants: [v(30, 'Cape', 'cape.png', { allowed_slots: ['cape'] })] },
    { id: 4, type: 'wings', name: 'Small Sheet Wings', variants: [v(40, 'Wings', 'wings.zip', { allowed_slots: ['wings'] })] },
    { id: 5, type: 'gadget', name: 'New Kind', variants: [v(50, 'x', 'gone.zip')] },
    { id: 6, type: 'hat', name: 'Nothing in it', variants: [] },
    { id: 7, type: 'emote', name: 'Cry', variants: [v(70, 'Cry', 'cry.zip')] },
    { id: 8, type: 'emote', name: 'Still', variants: [v(80, 'Still', 'still.zip')] },
  ],
}
const meshes = (o: Object3D) => {
  const out: Mesh[] = []
  o.traverse((x) => x instanceof Mesh && out.push(x))
  return out
}
const item = (id: string) => pp.itemById!(id)!

beforeAll(async () => {
  installCdn(LUNAR_FULL)
  installUrls({ ...FILES, '/polyplus/cosmetics': API }, [CDN])
  installBitmapStubs()
  await pp.load()
})
afterAll(() => vi.unstubAllGlobals())

describe('PolyPlus catalog', () => {
  it('is one item per group, with slim and wide files as one variant', () => {
    const { entries, files } = buildPolyCatalog(API as never)
    // plain data: a worker posts it
    expect(structuredClone(entries)).toEqual(entries)
    expect(entries.map((e) => e.item.name)).toEqual(['A Cape', 'Cry', 'New Kind', 'Small Sheet Wings', 'Still', 'Test Boots', 'Test Hat'])
    expect(files).toBe(10)
    const hat = entries.at(-1)!
    // two variants of one name are told apart
    expect(hat.variants.map((x) => x.name)).toEqual(['Blue', 'Red', 'Red (2)'])
    expect(hat.variants[0]!.slim!.url).toBe(`${CDN}hat-slim.zip?h=${'f'.repeat(64)}`)
  })
  it('shows live models on the cards, and covers for emotes', () => {
    for (const i of pp.items('everything')) expect(i.thumb, i.name).toBe(i.category === 'emote' ? 'image' : undefined)
  })
  it('puts unknown types under Other', () => {
    expect(item('5').category).toBe('other')
    expect(pp.categories().map((c) => c.id)).toEqual(['everything', 'hat', 'cape', 'wings', 'boots', 'emote', 'other', 'outfit'])
  })
  it('an empty answer is an empty catalog', () => expect(buildPolyCatalog({}).entries).toEqual([]))
})

describe('PolyPlus models', () => {
  it('leaves macOS metadata out of a bundle', () => {
    expect([...readBundle('a.zip?h=1', FILES[`${CDN}hat.zip`]!.slice().buffer as ArrayBuffer).keys()].sort()).toEqual(['hat.animation.json', 'hat.geo.json', 'hat.png'])
  })
  it('reads the glow level from bone names', () => {
    expect(glowOf('orb.glow15')).toEqual({ glow: 1 })
    expect(glowOf('left_glow.3')).toEqual({ glow: 0.2 })
    expect(glowOf('glower')).toBeUndefined()
  })
  it('plays the animation and the stacked texture frames, and swaps variants', async () => {
    const m = await pp.loadModel(item('1'))
    expect(m.frames).toBe(4)
    expect(m.variants).toEqual(['Blue', 'Red', 'Red (2)'])
    const brim = m.object.getObjectByName('brim')!
    m.tick(1000)
    expect(Math.abs(brim.rotation.y)).toBeCloseTo(Math.PI / 2, 3)
    await m.setVariant!('Red')
    expect(m.object.getObjectByName('brim')).toBeUndefined()
    const red = m.object.getObjectByName('red.glow15')!
    expect((meshes(red)[0]!.material as MeshLambertMaterial).emissive.r).toBe(1)
    m.dispose()
  })
  it('the last variant asked for wins', async () => {
    const m = await pp.loadModel(item('1'))
    await Promise.all([m.setVariant!('Red'), m.setVariant!('Blue')])
    expect(m.variant).toBe('Blue')
    expect(m.object.getObjectByName('brim')).toBeDefined()
    m.dispose()
  })
  it('slim players get the slim model', async () => {
    const m = await pp.loadModel(item('1'), { raw: true, slim: true })
    expect(m.object.getObjectByName('thin')).toBeDefined()
  })
  it('uses the real size of a texture smaller than its geometry says', async () => {
    const m = await pp.loadModel(item('4'))
    // 32x64 is two 32x32 frames, not a part of a 128 px sheet
    expect(m.frames).toBe(2)
    const uv = meshes(m.object)[0]!.geometry.attributes.uv!
    expect(Math.max(...Array.from({ length: uv.count }, (_, i) => uv.getX(i)))).toBeCloseTo(1)
  })
  it('offers every variant for download', async () => {
    const names = (await pp.sourceFiles!(item('1'))).map((f) => f.name)
    expect(names).toEqual(expect.arrayContaining(['Blue/hat.geo.json', 'Blue (slim)/hat.png', 'Red (2)/hat.png']))
    expect(await pp.source!(item('1'))).toEqual([{ title: 'Cosmetics catalog', data: API.cosmetics.find((c) => c.id === 1) }])
    expect((await pp.sourceFiles!(item('3'))).map((f) => f.name)).toEqual(['cape.png'])
  })
  it('hangs each boot on its own leg', async () => {
    const m = await pp.dressPlayer!([item('2'), item('3')])
    m.object.updateMatrixWorld(true)
    const x = (name: string) => new Box3().setFromObject(m.object.getObjectByName(name)!).getCenter(m.object.position.clone()).x
    // the player faces the camera, so the left leg is on the right
    expect(Math.sign(x('l'))).toBe(-Math.sign(x('r')))
    const up = (o: Object3D | null): string[] => (o ? [o.name, ...up(o.parent)] : [])
    expect(up(m.object.getObjectByName('l')!)).toContain('left_leg')
    expect(up(m.object.getObjectByName('r')!)).toContain('right_leg')
    m.dispose()
  })
  it('says so when a file is gone', async () => {
    await expect(pp.loadModel(item('5'))).rejects.toThrow('404')
  })
})

describe('PolyPlus emotes', () => {
  const find = (o: Object3D, name: string) => o.getObjectByName(name)!
  const up = (o: Object3D | null): string[] => (o ? [o.name, ...up(o.parent)] : [])
  const height = (m: { object: Object3D }, o: Object3D) => {
    m.object.updateMatrixWorld(true)
    return m.object.children[0]!.worldToLocal(new Box3().setFromObject(o).getCenter(new Vector3())).y * 16
  }

  it('moves each part on its own; props ride on the head once, not twice', async () => {
    const m = await pp.loadModel(item('7'))
    expect(m.timeline!.duration).toBe(2)
    m.timeline!.seek(1)
    // the body tips over, the head only rises
    expect(height(m, find(m.object, 'head'))).toBeCloseTo(32, 0)
    expect(up(find(m.object, 'tears'))).toContain('head')
    expect(height(m, find(m.object, 'tears'))).toBeCloseTo(26 + 4 - 2, 1)
    expect(m.files).toHaveLength(3)
    m.dispose()
  })
  it('poses a dressed player', async () => {
    expect(pp.emoteCategory).toBe('emote')
    const m = await pp.dressPlayer!([item('1'), item('3')], item('7'))
    expect(up(find(m.object, 'brim'))).toContain('head')
    expect(up(find(m.object, 'bipedBody'))).toContain('body')
    m.dispose()
  })
  it('explains a bundle without an animation', async () => {
    await expect(pp.loadModel(item('8'))).rejects.toThrow('no animation')
  })
})
