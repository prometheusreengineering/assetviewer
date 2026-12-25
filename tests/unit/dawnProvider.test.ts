import { Mesh, Vector3, type Object3D } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { dawnProvider as dp, EVERYTHING, normalizeAnims } from '../../src/providers/dawn'
import { FLAT_SHIELD } from '../../src/providers/dawn/catalog'
import { visibleBox } from '../../src/three/fit'
import { DAWN_FILES, G, HAT_ANIM } from '../fixtures/dawn'
import { installBitmapStubs } from '../helpers/bitmaps'
import { installCdn, installDawnCdn, type FakeCdn } from '../helpers/cdnMock'
import { LUNAR_FULL } from '../fixtures/lunar'

let cdn: FakeCdn
const item = (id: string) => dp.itemById!(id)!
const meshes = (o: Object3D) => {
  const out: Mesh[] = []
  o.traverse((x) => x instanceof Mesh && out.push(x))
  return out
}

beforeAll(async () => {
  // Lunar's CDN serves the player body for the outfit builder
  installCdn(LUNAR_FULL)
  cdn = installDawnCdn(DAWN_FILES)
  installBitmapStubs()
  await dp.load()
})
afterAll(() => vi.unstubAllGlobals())

describe('failed downloads', () => {
  it('an image that failed to download can be tried again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
    await expect(dp.imageUrl(item('shields/testShield'))).rejects.toThrow('404')
    vi.stubGlobal('fetch', cdn.fetch)
    expect(await dp.imageUrl(item('shields/testShield'))).toMatch(/^blob:/)
  })
})

describe('catalog in the UI', () => {
  it('categories: Everything, cosmetics in sidebar order, then resources', () => {
    const cats = dp.categories()
    expect(cats.map((c) => c.id)).toEqual(['everything', 'hats', 'wings', 'auras', 'cloaks', 'shields', 'boots', 'trim', 'emotes', 'models', 'lang', 'outfit'])
    // emotes aren't outfit slots (nor counted as wearable), and there are no poses yet
    expect(cats.find((c) => c.id === 'emotes')).toMatchObject({ label: 'Emotes', count: 2, group: 'Emotes' })
    expect(dp.emoteCategory).toBeNull()
    expect(cats.at(-1)).toMatchObject({ label: 'Outfit builder', group: 'Tools', count: 10 })
    expect(cats.find((c) => c.id === 'hats')).toMatchObject({ label: 'Hats', count: 3, group: 'Cosmetics (3D)' })
    expect(cats.find((c) => c.id === 'lang')).toMatchObject({ label: 'Language files', group: 'Resources' })
    expect(cats[0]!.count).toBe(dp.items(EVERYTHING).length)
  })

  it('enriches fields for filtering', () => {
    expect(item('hats/testHat').fields).toMatchObject({ category: 'Hats', collection: 'Test', kind: 'Model', type: '3D', ext: 'webp', hasAnimation: true, model: true })
    expect(item('hats/testHatBlue').fields).toMatchObject({ kind: 'Colour variant', variantOf: 'Test Hat', hasAnimation: true })
    expect(item('boots/lonelyBoots').fields).toMatchObject({ type: '2D', model: false })
    // `animated` would make the UI read stacked-frame layouts; Dawn images animate natively
    expect(item('cloaks/testCape').fields.animated).toBeUndefined()
  })

  it('fields only offer what the category has', () => {
    const keys = (c: string) => dp.fields(c).map((f) => f.key)
    expect(keys('hats')).toEqual(expect.arrayContaining(['name', 'category', 'collection', 'kind', 'width', 'height', 'variantOf', 'hasAnimation']))
    expect(keys('lang')).not.toContain('width')
    expect(dp.fields('hats').find((f) => f.key === 'kind')!.options).toEqual(['Colour variant', 'Model'])
  })

  it('info rows', () => {
    expect(dp.info!(item('hats/testHatBlue'))).toMatchObject({ Type: '3D model', Category: 'Hats', Collection: 'Test', 'Variant of': 'Test Hat', 'Animated model': 'Yes', Path: `${G}hats/testHatBlue.webp` })
  })

  it("the provider's own data: index entries and the .meta.json", async () => {
    const groups = await dp.source!(item('hats/testHat'))
    expect(groups.map((g) => g.title)).toEqual(expect.arrayContaining(['testHat.webp', 'testHat.geo.json', 'Inside testHat.meta.json']))
    expect(groups.find((g) => g.title === 'testHat.webp')!.data).toMatchObject({ name: `${G}hats/testHat.webp`, hash: expect.stringMatching(/^[0-9a-f]{40}$/), url: expect.any(String) })
    expect(await dp.source!({ id: 'x', name: 'x', category: 'x', fields: {}, render: 'file' })).toEqual([])
  })

  it('stats, indexed files and their owners', () => {
    expect(dp.stats!()).toMatchObject({ items: dp.items(EVERYTHING).length, files: DAWN_FILES.length })
    expect(dp.stats!().indexes[0]).toMatch(/^[0-9a-f]{40}$/)
    const files = dp.indexedFiles!()
    expect(files.find((f) => f.path === `${G}pets/strayAura.webp`)!.name).toBe('Stray Aura')
    expect(dp.fileItem!(`${G}hats/testHat.meta.json`).id).toBe('hats/testHat')
    expect(dp.fileItem!('nowhere/x.bin')).toMatchObject({ render: 'file', category: 'other' })
  })
})

describe('normalizeAnims', () => {
  it('names states by the last part of the GeckoLib key and drops the empty null animation', () => {
    expect(Object.keys(normalizeAnims(HAT_ANIM as never).animations)).toEqual(['idle'])
  })
})

describe('models', () => {
  it('a model with its own animation states, fitted for the plain view and mirrored back', async () => {
    const m = await dp.loadModel(item('hats/testHat'))
    expect(m.states).toEqual(['idle'])
    expect(m.state).toBe('idle')
    expect(meshes(m.object).length).toBe(2)
    const box = visibleBox(m.object)
    expect(Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z)).toBeCloseTo(1.6, 1)
    // the geometry root is mirrored on x (Bedrock is x-mirrored); in player space on z instead
    const mirrored = (o: Object3D, axis: 'x' | 'z') => {
      let n = 0
      o.traverse((x) => void (x.scale[axis] < 0 && n++))
      return n
    }
    expect([mirrored(m.object, 'x'), mirrored(m.object, 'z')]).toEqual([1, 0])
    const raw = await dp.loadModel(item('hats/testHat'), { raw: true })
    expect([mirrored(raw.object, 'x'), mirrored(raw.object, 'z')]).toEqual([0, 1])
    m.tick(1000)
    m.dispose()
  })

  it('downloads carry the model, texture, animation and meta', async () => {
    const m = await dp.loadModel(item('hats/testHat'))
    expect(m.files.map((f) => f.name).sort()).toEqual(['testHat.animation.json', 'testHat.geo.json', 'testHat.meta.json', 'testHat.webp'])
  })

  it('a variant draws its own texture on the borrowed model', async () => {
    cdn.requests.length = 0
    const m = await dp.loadModel(item('hats/testHatBlue'))
    expect(meshes(m.object).length).toBe(2)
    expect(cdn.requests.some((u) => u.includes('hats/testHatBlue.webp'))).toBe(true)
    expect(cdn.requests.some((u) => u.includes('hats/testHat.geo.json'))).toBe(true)
    expect((await dp.sourceFiles!(item('hats/testHatBlue'))).map((f) => f.name).sort()).toEqual(['testHat.animation.json', 'testHat.geo.json', 'testHat.meta.json', 'testHatBlue.webp'])
  })

  it('wings have several states', async () => {
    const m = await dp.loadModel(item('wings/testWings'))
    expect(m.states).toEqual(['idle', 'fly'])
    m.setState('fly')
    expect(m.state).toBe('fly')
  })

  it('an armor trim draws each slot piece with its own texture', async () => {
    const m = await dp.loadModel(item('trim/glowTrim'))
    expect(meshes(m.object).length).toBe(3)
    const maps = new Set(meshes(m.object).map((x) => (x.material as { map: unknown }).map))
    expect(maps.size).toBe(2)
    expect(m.files.map((f) => f.name).sort()).toEqual(['chest.geo.json', 'glowTrim_chest.webp', 'glowTrim_head.webp', 'head.geo.json'])
  })

  it('cloaks on the OptiFine cape box, flat shields on the shared model', async () => {
    const cape = await dp.loadModel(item('cloaks/testCape'))
    expect(meshes(cape.object).length).toBe(1)
    expect(cape.files.map((f) => f.name)).toEqual(['testCape.avif'])
    const shield = await dp.loadModel(item('shields/testShield'))
    expect(meshes(shield.object).length).toBe(1)
    expect(shield.files.map((f) => f.name).sort()).toEqual([FLAT_SHIELD.split('/').pop(), 'testShield.avif'].sort())
  })

  it("an emote plays on the viewer's skin built into its skeleton, with its props", async () => {
    const m = await dp.loadModel(item('emotes/emoteCandy'))
    expect(item('emotes/emoteCandy').fields).toMatchObject({ kind: 'Emote', category: 'Emotes', hasAnimation: true })
    // six player parts (base + outer layer) and the bucket
    expect(meshes(m.object).length).toBe(13)
    expect(m.timeline).toBeDefined()
    // the right arm (and the bucket in its hand) waves: the hand moves between ticks
    const hand = () => {
      m.object.updateMatrixWorld(true)
      return new Vector3().setFromMatrixPosition(m.object.getObjectByName('bucket')!.matrixWorld)
    }
    m.timeline!.seek(0)
    const rest = hand()
    m.timeline!.seek(0.5)
    expect(hand().distanceTo(rest)).toBeGreaterThan(0.1)
    expect(m.files.map((f) => f.name).sort()).toEqual(['emoteCandy.animation.json', 'emoteCandy.geo.json', 'emoteCandy.webp'])
    m.dispose()
    // no props: just the player, and no texture is fetched
    const bare = await dp.loadModel(item('emotes/emoteBow'))
    expect(meshes(bare.object).length).toBe(12)
    expect(bare.files.map((f) => f.name).sort()).toEqual(['emoteBow.animation.json', 'emoteBow.geo.json'])
    // not wearable
    await expect(dp.loadModel(item('emotes/emoteBow'), { raw: true })).rejects.toThrow('emote')
  })

  it('images have no model; their url is a blob of the cached bytes', async () => {
    await expect(dp.loadModel(item('boots/lonelyBoots'))).rejects.toThrow('no 3D model')
    const url = await dp.imageUrl(item('boots/lonelyBoots'))
    expect(url).toMatch(/^blob:/)
    expect(await dp.imageUrl(item('boots/lonelyBoots'))).toBe(url)
  })

  it('raw files show their text', async () => {
    const r = await dp.rawFile!(item('game/lang/en_us.json'))
    expect(r).toMatchObject({ name: 'en_us.json', size: r.text!.length })
    expect(JSON.parse(r.text!)).toEqual({ 'feather.modulename.cosmetic': 'Cosmetics' })
    expect(r.url).toMatch(/^blob:/)
  })

  it('estimates sizes from fetched files, else typical sizes', () => {
    expect(dp.estimateSize!(item('hats/testHat'))).toBeGreaterThan(0)
    expect(dp.estimateSize!(item('cloaks/plainCloak'))).toBe(20_000)
  })
})

describe('dimensions', () => {
  it('reads WebP and AVIF headers with Range requests', async () => {
    const items = [item('cloaks/testCape'), item('cloaks/plainCloak'), item('game/lang/en_us.json')]
    const progress: number[] = []
    await dp.ensureDimensions!(items, (d) => progress.push(d), new AbortController().signal)
    expect(item('cloaks/testCape').fields).toMatchObject({ width: 352, height: 272 })
    expect(item('cloaks/plainCloak').fields).toMatchObject({ width: 22, height: 17 })
    expect(item('game/lang/en_us.json').fields.width).toBeUndefined()
    expect(progress.at(-1)).toBe(2)
  })
})

describe('dressPlayer', () => {
  it("dresses Lunar's player: anchors follow bones, cloaks hang on the back, shields go in the left hand", async () => {
    const ids = ['hats/testHat', 'boots/testBoots', 'cloaks/testCape', 'shields/testShield', 'trim/glowTrim', 'boots/lonelyBoots']
    const m = await dp.dressPlayer!(ids.map(item))
    m.object.updateMatrixWorld(true)
    const under = (bone: string) => {
      let found: Object3D | undefined
      m.object.traverse((o) => void (o.name === bone && (found = o)))
      return found
    }
    const named = (name: string) => {
      const out: Object3D[] = []
      m.object.traverse((o) => void (o.name === name && out.push(o)))
      return out
    }
    // each anchor is socketed: holder -> player bone
    const parentBone = (o: Object3D) => o.parent?.parent?.name
    expect(named('anchor_head').map(parentBone)).toEqual(['head', 'head'])
    expect(named('anchor_rightleg').map(parentBone)).toEqual(['right_leg'])
    expect(named('anchor_rightarm').map(parentBone)).toEqual(['right_arm'])
    expect(named('bipedBody').map(parentBone)).toEqual(['low_body'])
    expect(under('left_arm')).toBeDefined()
    // the flat image boots aren't worn; the rest bring their files
    expect(new Set(m.files.map((f) => f.name))).toContain('testCape.avif')
    expect(m.files.some((f) => f.name.startsWith('lonelyBoots'))).toBe(false)
    m.tick(500)
    m.dispose()
  })
})
