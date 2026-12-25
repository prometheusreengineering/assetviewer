import { Box3, Mesh, Vector3, type MeshLambertMaterial, type Object3D } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { labyProvider as lp, ratioFrames } from '../../src/providers/laby'
import { attachPoint, boneHidden, bonePaint, buildLabyCatalog, categoryOf, COSMETICS_INDEX, defaultOptions, EMOTES_INDEX, labyEmoteSequence, labyStates, triggersOf, type LabyCosmetic } from '../../src/providers/laby/catalog'
import { png } from '../fixtures/images'
import { LUNAR_FULL } from '../fixtures/lunar'
import { installBitmapStubs } from '../helpers/bitmaps'
import { installCdn } from '../helpers/cdnMock'
import { installUrls } from '../helpers/urlMock'

const UUID = '11111111-2222-3333-4444-555555555555'
const HEX = UUID.replace(/-/g, '')
const ASSETS = 'https://laby.net/api/v3/items/legacy-assets/dl/'
const c = (id: number, extra: Partial<LabyCosmetic> = {}): LabyCosmetic => ({ id, type: 'COSMETIC', name: `Item ${id}`, texture_directory: String(id), attached_to: 'BODY', scale: 1, ...extra })
const cube = (origin: number[], size: number[]) => ({ origin, size, uv: [0, 0] })
const geo = (bones: object[]) => ({ 'minecraft:geometry': [{ description: { texture_width: 16, texture_height: 16 }, bones }] })
const NO_ANIM = { animations: {} }

const LIST = [
  c(1, { attached_to: 'HEAD', category: 'HAT', position: 'HEAD_TOP', option_list: ['1_texture', 'rgb', 'rgb'], default_data: [UUID, 'ff0000', '00ff00'] }),
  c(2, { attached_to: 'LEG', category: 'SHOES', mirror: true, mirror_type: 'MIRROR' }),
  c(3, { attached_to: 'ARM', category: 'ARMS', option_list: ['side', 'offset[y=-1<3]'], default_data: ['1', '0;2;0'], scale: 0.5 }),
  c(4, { category: 'trails', particles: ['spark', 'splash'], option_list: ['rgb'], default_data: ['0080ff'] }),
  c(5, { type: 'WALKING_PET', category: null, frame_aspect_ratio: { width: 1, height: 1 }, frame_animation_delay: 100 }),
  c(6, { category: 'cloaks', option_list: ['mojang_uuid'], default_data: ['x'] }),
  c(7, { category: 'cloaks', draft: true }),
]
const scheme = (name: string, components: object, events = {}) => ({
  particle_effect: { description: { identifier: `labymod:${name}`, basic_render_parameters: { texture: `textures/particle/${name}` } }, events, components: { 'minecraft:emitter_rate_steady': { spawn_rate: 20 }, 'minecraft:particle_lifetime_expression': { max_lifetime: 5 }, ...components } },
})
const FILES: Record<string, string | Uint8Array | object> = {
  [COSMETICS_INDEX]: { cosmetics: Object.fromEntries(LIST.map((x) => [x.id, x])) },
}
const put = (id: number, geometry: object, animation: object, texture?: Uint8Array) => {
  FILES[`${ASSETS}cosmetics/${id}/geo.json`] = geometry
  FILES[`${ASSETS}cosmetics/${id}/animation.json`] = animation
  if (texture) FILES[`${ASSETS}cosmetics/${id}/texture.png`] = texture
}
put(1, geo([
  { name: 'base', cubes: [cube([-4, 8, -4], [8, 2, 8])] },
  { name: `layer_${HEX}_a`, cubes: [cube([0, 10, 0], [1, 1, 1])] },
  { name: `layer_${'9'.repeat(32)}`, cubes: [cube([0, 12, 0], [1, 1, 1])] },
  { name: 'color_1_brim', cubes: [cube([0, 14, 0], [1, 1, 1])] },
]), { animations: {
  wiggle: { anim_time_update: '-t IDLE -q true -p 5', bones: { base: { rotation: [0, 10, 0] } } },
  stand: { anim_time_update: '-t IDLE,SNEAK_IDLE -q true', bones: { base: { rotation: [0, 90, 0] } } },
  run: { anim_time_update: '-t MOVING', bones: {} },
} })
FILES[`${ASSETS}textures/1/${UUID}`] = png(16, 16)
put(2, geo([{ name: 'shoe', cubes: [cube([-1, -12, -4], [4, 4, 6])] }]), NO_ANIM, png(16, 16))
put(3, geo([{ name: 'ring', cubes: [cube([-2, -10, -2], [4, 2, 4])] }, { name: 'layer_right', cubes: [cube([0, 0, 0], [1, 1, 1])] }, { name: 'layer_right_negate', cubes: [cube([0, 0, 0], [1, 1, 1])] }]), NO_ANIM, png(16, 16))
put(4, geo([{ name: 'root', locators: { foot: [0, -20, 0] } }]), { animations: { walk: { anim_time_update: '-t MOVING -q true', animation_length: 1, particle_effects: { '0.0': { effect: 'spark', locator: 'foot' } } }, idle: { anim_time_update: '-t IDLE', animation_length: 1 } } })
FILES[`${ASSETS}cosmetics/4/particles/spark.particle.json`] = scheme('spark', {
  'minecraft:emitter_shape_box': { half_dimensions: [1, 0, 1] },
  'minecraft:particle_motion_dynamic': { linear_acceleration: [0, -10, 0] },
  'minecraft:particle_motion_collision': { collision_radius: 0.01, expire_on_contact: true, events: [{ event: 'land' }] },
  'minecraft:particle_appearance_tinting': { color: ['variable.color_0.r', 'variable.color_0.g', 'variable.color_0.b', 1] },
}, { land: { particle_effect: { effect: 'labymod:splash', type: 'emitter' } } })
FILES[`${ASSETS}cosmetics/4/particles/splash.particle.json`] = scheme('splash', {})
FILES[`${ASSETS}cosmetics/4/particles/textures/spark.png`] = png(16, 16)
put(5, geo([{ name: 'pet', cubes: [cube([-2, 0, -2], [4, 4, 4])] }]), NO_ANIM, png(16, 48))
put(6, geo([{ name: 'mini', cubes: [cube([0, 0, 0], [4, 4, 4])] }]), NO_ANIM)

const emoteFile = (id: number, file: string, data: object | Uint8Array) => (FILES[`https://laby.net/api/v3/items/legacy-assets/neo/emotes/${id}/${file}`] = data)
FILES[EMOTES_INDEX] = { emotes: {
  1: { id: 1, name: 'Ride', props: true, textureRatio: { width: 1, height: 1 }, textureAnimationDelay: 100 },
  2: { id: 2, name: 'Old one' },
  3: { id: 3, name: 'Nod', props: true, playerModel: true },
} }
emoteFile(1, 'animation.json', { animations: {
  start: { animation_length: 1, bones: { body: { position: [0, 16, 0] }, right_arm: { rotation: [-90, 0, 0] }, seat: { position: [0, -8, 0] } } },
  sit: { anim_time_update: '-t IDLE -q true', loop: true, animation_length: 3, bones: { head: { rotation: [0, 45, 0] } } },
  run: { anim_time_update: '-t MOVING', animation_length: 1, bones: {} },
} })
emoteFile(1, 'geo.json', geo([{ name: 'seat', cubes: [cube([-2, -20, -2], [4, 4, 4])] }]))
emoteFile(1, 'texture.png', png(16, 48))
emoteFile(2, 'animation.json', { timeout: 100, keyframes: [] })
emoteFile(3, 'animation.json', { animations: { nod: { animation_length: 1, bones: { chest: { rotation: [90, 0, 0] } } } } })
emoteFile(3, 'model_steve.json', geo([{ name: 'body' }, { name: 'chest', parent: 'body' }, { name: 'head', parent: 'chest' }]))

const item = (id: string) => lp.itemById!(id)!
const up = (o: Object3D | null): string[] => (o ? [o.name, ...up(o.parent)] : [])
const named = (o: Object3D, name: string) => {
  const out: Object3D[] = []
  o.traverse((x) => x.name === name && out.push(x))
  return out
}

beforeAll(async () => {
  installCdn(LUNAR_FULL)
  installUrls(FILES, ['https://laby.net/'])
  installBitmapStubs()
  await lp.load()
})
afterAll(() => vi.unstubAllGlobals())

describe('Laby catalog', () => {
  it('fills in the default options', () => {
    expect(defaultOptions(LIST[0]!)).toMatchObject({ texture: { dir: '1', uuid: UUID }, colors: ['ff0000', '00ff00'] })
    expect(defaultOptions(LIST[2]!)).toMatchObject({ right: true, offset: [0, 2, 0] })
    // values that don't fit their option are ignored
    expect(defaultOptions(c(9, { option_list: ['texture', 'rgb', 'offset'], default_data: ['../../x', 'red', '1;2'] }))).toEqual({ colors: ['ffffff'], right: false, offset: [0, 0, 0], skin: false })
    expect(defaultOptions(c(9, { option_list: ['rgb'], default_data: null })).colors).toEqual(['ffffff'])
  })
  it('sorts both spellings of a category together, pets by their type', () => {
    expect(['CLOAK', 'cloaks', 'WING', 'headwear', 'walking-pets'].map((x) => categoryOf(c(9, { category: x })))).toEqual(['cloaks', 'cloaks', 'wings', 'headgear', 'pets'])
    expect(categoryOf(c(9, { category: 'PARTNER' }))).toBe('other')
    expect(categoryOf(c(9, { type: 'FLYING_PET', category: null }))).toBe('pets')
    // an index can't put a cosmetic among the emotes
    expect(categoryOf(c(9, { category: 'emotes' }))).toBe('other')
  })
  it('keeps cosmetics and emotes of the same number apart', () => {
    const { entries } = buildLabyCatalog({ cosmetics: [c(2)] }, { emotes: { 2: { id: 2, name: 'Wave' } } })
    // plain data: a worker posts it
    expect(structuredClone(entries)).toEqual(entries)
    expect(entries.map((e) => e.item.id)).toEqual(['c2', 'e2'])
  })
  it('hides layers of other textures, arms and sides', () => {
    const o = { texture: UUID, slim: false, right: false }
    expect(boneHidden(`layer_${HEX}_x`, o)).toBe(false)
    expect(boneHidden(`layer_${HEX}_negate`, o)).toBe(true)
    expect(boneHidden(`layer_${'0'.repeat(32)}`, o)).toBe(true)
    expect(boneHidden('layer_slim', o)).toBe(true)
    expect(boneHidden('layer_slim_negate', o)).toBe(false)
    expect(boneHidden('layer_right', { ...o, right: true })).toBe(false)
    expect(boneHidden('player_head', o)).toBe(false)
  })
  it('reads colours and glow from bone names', () => {
    expect(bonePaint('color_1_a', ['a', 'b'])).toEqual({ color: 'b' })
    expect(bonePaint('color_5', ['a'])).toBeUndefined()
    expect(bonePaint('color_rainbow_4000', [])).toEqual({ rainbowMs: 4000 })
    expect(bonePaint('glow_eyes', [])).toEqual({ glow: 1 })
    expect(bonePaint('colorful', ['a'])).toBeUndefined()
  })
  it('turns trigger flags into the states of the menu', () => {
    expect(triggersOf('-t IDLE,MOVING -q true -p 6 -c SNEAKING')).toEqual({ on: ['IDLE', 'MOVING'], chance: 6, sneaking: true })
    expect(triggersOf(undefined)).toEqual({ on: [], chance: 100, sneaking: undefined })
    // the likeliest idle is the default one
    const s = labyStates(FILES[`${ASSETS}cosmetics/1/animation.json`] as never)
    expect(Object.keys(s.file.animations!)).toEqual(['idle', 'moving', 'wiggle'])
    // nothing plays while standing still
    expect(Object.keys(labyStates({ animations: { hop: { anim_time_update: '-t MOVING', bones: {} } } } as never).file.animations!)).toEqual(['rest', 'moving'])
    expect(Object.keys(labyStates({ animations: { only: { bones: {} } } }).file.animations!)).toEqual(['idle'])
  })
  it('knows where cosmetics hang', () => {
    expect(attachPoint(c(1, { attached_to: 'ARM' }), true, true)).toEqual({ part: 'rightarm', at: [-5.5, 24, 0] })
    expect(attachPoint(c(1, { attached_to: 'LEG' }), false, false)).toEqual({ part: 'leftleg', at: [2, 12, 0] })
    expect(attachPoint(c(1, { type: 'WALKING_PET', attached_to: 'HEAD' }), false, false).at[1]).toBe(0)
  })
  it('counts frames from the aspect ratio of one', () => {
    expect(ratioFrames({ width: 22, height: 170 }, { width: 22, height: 17 }, 500)).toMatchObject({ count: 10 })
    expect(ratioFrames({ width: 22, height: 17 }, { width: '22', height: '17' }, 500).count).toBe(1)
    expect(ratioFrames({ width: 22, height: 170 }, undefined, 500).count).toBe(1)
  })
})

describe('Laby models', () => {
  it('shows the default texture\'s layers in the default colours', async () => {
    const m = await lp.loadModel(item('c1'))
    expect([m.states, m.state]).toEqual([['idle', 'moving', 'wiggle'], 'idle'])
    expect(m.object.getObjectByName(`layer_${HEX}_a`)!.visible).toBe(true)
    expect(m.object.getObjectByName(`layer_${'9'.repeat(32)}`)!.visible).toBe(false)
    const mat = (m.object.getObjectByName('color_1_brim')!.children[0] as Mesh).material as MeshLambertMaterial
    expect([mat.color.r, mat.color.g]).toEqual([0, 1])
    m.dispose()
  })
  it('draws a pair on both legs, mirrored', async () => {
    const m = await lp.dressPlayer!([item('c2')])
    m.object.updateMatrixWorld(true)
    const shoes = named(m.object, 'shoe')
    expect(shoes.map((s) => up(s).find((n) => /_leg$/.test(n))).sort()).toEqual(['left_leg', 'right_leg'])
    const [a, b] = shoes.map((s) => new Box3().setFromObject(s))
    expect(a!.max.x).toBeCloseTo(-b!.min.x, 5)
    expect(a!.min.y).toBeCloseTo(b!.min.y, 5)
  })
  it('puts a one-sided item on its default side, scaled and moved', async () => {
    const m = await lp.dressPlayer!([item('c3')])
    expect(up(named(m.object, 'ring')[0]!)).toContain('right_arm')
    expect(named(m.object, 'layer_right')[0]!.visible).toBe(true)
    expect(named(m.object, 'layer_right_negate')[0]!.visible).toBe(false)
  })
  it('stands pets on the floor at their own size', async () => {
    const m = await lp.dressPlayer!([item('c5')])
    m.object.updateMatrixWorld(true)
    const floor = m.object.children[0]!.localToWorld(new Vector3()).y
    expect(new Box3().setFromObject(named(m.object, 'pet')[0]!).min.y).toBeCloseTo(floor, 2)
    expect((await lp.loadModel(item('c5'))).frames).toBe(3)
  })
  it('draws a Minime with the player\'s skin, and fails without any texture', async () => {
    await expect(lp.loadModel(item('c6'))).resolves.toBeDefined()
    await expect(lp.loadModel(item('c7'))).rejects.toThrow('404')
  })
  it('a trail shows its walking particles, in the chosen colour and in blocks', async () => {
    const m = await lp.loadModel(item('c4'))
    const drawn = () => {
      const out: Mesh[] = []
      m.object.traverse((o) => o instanceof Mesh && o.geometry.attributes.aCenter && o.geometry.drawRange.count > 0 && out.push(o))
      return out
    }
    for (let t = 0; t < 400; t += 50) m.tick(t)
    const spark = drawn()[0]!
    expect([...(spark.geometry.attributes.aColor!.array as Float32Array).slice(0, 3)].map((x) => Math.round(x * 255))).toEqual([0, 128, 255])
    const n = spark.geometry.drawRange.count / 6
    const xs = Array.from({ length: n }, (_, i) => spark.geometry.attributes.aCenter!.getX(i * 4))
    expect(Math.max(...xs.map(Math.abs))).toBeGreaterThan(0.1)
    // landing on the floor starts the next effect
    for (let t = 400; t < 1500; t += 50) m.tick(t)
    expect(drawn().length).toBeGreaterThan(1)
    m.dispose()
  })
  it('a nameless draft goes by its number', () => {
    const { entries } = buildLabyCatalog({}, { emotes: [{ id: 7, name: '' }] })
    expect(entries[0]!.item.name).toBe('Emote 7')
  })
  it('hands out its catalog entry whole', async () => {
    expect(await lp.source!(item('c1'))).toEqual([{ title: 'Cosmetics catalog', data: expect.objectContaining({ id: 1, type: 'COSMETIC' }) }])
    expect(await lp.source!(item('e1'))).toEqual([{ title: 'Emotes catalog', data: expect.objectContaining({ id: 1 }) }])
  })
  it('offers its files, without the ones it doesn\'t have', async () => {
    expect((await lp.sourceFiles!(item('c4'))).map((f) => f.name)).toEqual(['geo.json', 'animation.json'])
    expect((await lp.sourceFiles!(item('c1'))).map((f) => f.name)).toEqual(['geo.json', 'animation.json', 'texture.png'])
  })
})

describe('Laby emotes', () => {
  /** Centre of what a bone draws, in px above the feet: fitting is undone. */
  const centre = (m: { object: Object3D }, name: string) => {
    m.object.updateMatrixWorld(true)
    const rig = m.object.children[0]!
    const at = new Box3().setFromObject(named(m.object, name)[0]!).getCenter(new Vector3())
    return rig.worldToLocal(at).multiplyScalar(16)
  }

  it('plays the start, then what a standing player does', () => {
    expect(labyEmoteSequence({ animations: { a: {}, b: { anim_time_update: '-t idle' } as never, c: { anim_time_update: '-t MOVING' } as never } })).toEqual(['a', 'b'])
    // a start that loops never gets to the next one
    expect(labyEmoteSequence({ animations: { a: { loop: true }, b: { anim_time_update: '-t IDLE' } as never } })).toEqual(['a'])
    expect(labyEmoteSequence({ animations: { c: { anim_time_update: '-t MOVING' } as never } })).toEqual(['c'])
    expect(labyEmoteSequence({ animations: {} })).toEqual([])
  })
  it('lists them as emotes, not as something to wear', () => {
    expect(lp.items('emotes').map((e) => e.name)).toEqual(['Nod', 'Old one', 'Ride'])
    expect(lp.emoteCategory).toBe('emotes')
  })
  it('moves the whole player with `body`, and the props on their own', async () => {
    const m = await lp.loadModel(item('e1'))
    expect(m.timeline!.duration).toBe(4)
    m.timeline!.seek(0.5)
    // the torso's middle is 18 px up, lifted by 16
    expect(centre(m, 'chest').y).toBeCloseTo(34, 1)
    // the seat is drawn around the neck (24 px), at -18, and lowered by 8: not lifted with the player
    expect(centre(m, 'seat').y).toBeCloseTo(-2, 1)
    m.timeline!.seek(2)
    expect(centre(m, 'chest').y).toBeCloseTo(18, 1)
    expect(named(m.object, 'head')[0]!.rotation.y).not.toBe(0)
    expect(m.files.map((f) => f.name)).toEqual(['animation.json', 'geo.json', 'texture.png'])
    m.dispose()
  })
  it('hangs the head from the chest when its player model does, and does without missing props', async () => {
    const m = await lp.loadModel(item('e3'))
    expect(up(named(m.object, 'head')[0]!)).toContain('chest')
    m.dispose()
    const flat = await lp.loadModel(item('e1'))
    expect(up(named(flat.object, 'head')[0]!)).not.toContain('chest')
    flat.dispose()
  })
  it("says so when an emote is in the format the client gave up on", async () => {
    await expect(lp.loadModel(item('e2'))).rejects.toThrow('old format')
  })
  it('poses a dressed player: the hat is on the head, each glove on its arm', async () => {
    const m = await lp.dressPlayer!([item('c1'), item('c3')], item('e1'))
    expect(up(named(m.object, 'anchor_head')[0]!)).toContain('head')
    expect(up(named(m.object, 'anchor_rightarm')[0]!)).toContain('right_arm')
    m.timeline!.seek(0.5)
    // the hat's rim is 9 px above its origin at the neck
    expect(centre(m, 'base').y).toBeCloseTo(24 + 9 + 16, 0)
    m.tick(100)
    m.dispose()
  })
})
