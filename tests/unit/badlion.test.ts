// Badlion Client from made-up jars: the ZIP reader, MD5 models, the catalog, models, dressing and the kept copy.
import { strToU8, zipSync } from 'fflate'
import { Box3, Mesh, MeshBasicMaterial, SkinnedMesh, Vector3, type MeshLambertMaterial, type Object3D } from 'three'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { badlionProvider as bp, badlionState, connect } from '../../src/providers/badlion'
import { buildBadlionCatalog, mergeDumps } from '../../src/providers/badlion/catalog'
import { packJars, packSize, readEntry, readJar, unpackJars } from '../../src/providers/badlion/jars'
import { visibleBox } from '../../src/three/fit'
import { buildMd5, parseMd5Anim, parseMd5Mesh } from '../../src/three/md5'
import { badlionJars, MD5_MESH, md5Anim, pickedFolder, REGISTRY } from '../fixtures/badlion'
import { LUNAR_FULL } from '../fixtures/lunar'
import { installBitmapStubs } from '../helpers/bitmaps'
import { installCdn } from '../helpers/cdnMock'

const store = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  createStore: () => 'own-store',
  get: async (k: string) => store.get(k),
  set: async (k: string, v: unknown) => void store.set(k, v),
  del: async (k: string) => void store.delete(k),
}))

const NATIVE = globalThis.DecompressionStream
const JARS = badlionJars()
const objects = () => pickedFolder('objects', JARS)
const item = (id: string) => bp.itemById!(id)!
const blob = (b: Uint8Array) => new Blob([b.slice().buffer as ArrayBuffer])
const box = (o: Object3D) => (o.updateMatrixWorld(true), visibleBox(o))
const meshes = (o: Object3D) => {
  const out: Mesh[] = []
  o.traverse((x) => x instanceof Mesh && out.push(x))
  return out
}
/** Names of everything above an object. */
const up = (o: Object3D | null): string[] => (o ? [o.name, ...up(o.parent)] : [])

beforeAll(() => {
  installBitmapStubs()
  installCdn(LUNAR_FULL)
})
afterAll(() => vi.unstubAllGlobals())

describe('jar reader', () => {
  it.each([0, 6] as const)('reads single files at level %i, past a comment', async (level) => {
    const zip = blob(zipSync({ 'a/one.txt': strToU8('one'.repeat(50)), 'a/two.txt': strToU8('two') }, { level, comment: 'PK a comment' }))
    const jar = await readJar(zip, (p) => p.endsWith('one.txt'))
    expect([...jar.keys()]).toEqual(['a/one.txt'])
    expect(new TextDecoder().decode(await readEntry(jar.get('a/one.txt')!))).toBe('one'.repeat(50))
  })
  it('refuses what is no ZIP, or damaged', async () => {
    await expect(readJar(new Blob(['hello']), () => true)).rejects.toThrow('not a ZIP')
    await expect(readEntry({ blob: new Blob(['x'.repeat(60)]), start: 0, end: 60, deflated: false, size: 5 })).rejects.toThrow('damaged')
  })
  it.each(['the browser', 'fflate'])('unpacks with %s, and reports damaged data', async (by) => {
    if (by === 'fflate') vi.stubGlobal('DecompressionStream', undefined)
    try {
      const text = 'some text '.repeat(20000)
      const e = (await readJar(blob(zipSync({ a: strToU8(text) }, { level: 6 })), () => true)).get('a')!
      expect(new TextDecoder().decode(await readEntry(e))).toBe(text)
      const bytes = new Uint8Array(await e.blob.arrayBuffer())
      bytes.fill(0xff, 31, 31 + e.size)
      await expect(readEntry({ ...e, blob: blob(bytes) })).rejects.toThrow()
    } finally {
      if (by === 'fflate') vi.stubGlobal('DecompressionStream', NATIVE)
    }
  })
  it('packs the wanted files into one Blob and reads them back', async () => {
    const jar = await readJar(blob(JARS['data0.jar']!), (p) => p.endsWith('.obj'))
    const pack = packJars(jar)
    expect(pack.blob.size).toBe(packSize(jar))
    expect(pack.blob.size).toBeLessThan(JARS['data0.jar']!.length)
    const back = unpackJars(pack)
    for (const [path, e] of jar) expect(await readEntry(back.get(path)!)).toEqual(await readEntry(e))
  })
})

describe('MD5 models', () => {
  const build = () => {
    const m = buildMd5(parseMd5Mesh(MD5_MESH), new MeshBasicMaterial())
    return { ...m, box: () => box(m.object) }
  }
  it('reads joints, weights and triangles; z up becomes y up', () => {
    const { joints, parts } = parseMd5Mesh(MD5_MESH)
    expect(joints.map((j) => [j.name, j.parent])).toEqual([['Body', -1], ['Prop 2', 0]])
    expect(parts[0]!.tris).toHaveLength(2)
    const b = build().box()
    expect(b.max.y).toBeCloseTo(3, 5)
    expect(b.max.x).toBeCloseTo(1, 5)
    expect(b.max.z).toBeCloseTo(0, 5)
  })
  it('poses between frames, loops, and goes back to rest', () => {
    const m = build()
    // Lines ended by a lone carriage return are lines too.
    const anim = parseMd5Anim(md5Anim([4, 6]))
    expect([anim.fps, anim.frames.length]).toEqual([10, 2])
    m.pose(anim, 0.05)
    expect(m.box().max.y).toBeCloseTo(6, 4)
    m.pose(anim, 0.2)
    expect(m.box().max.y).toBeCloseTo(5, 4)
    m.pose(undefined, 0)
    expect(m.box().max.y).toBeCloseTo(3, 4)
  })
  it('collapses props parked far away', () => {
    const m = build()
    m.pose(parseMd5Anim(md5Anim([500_000])), 0)
    expect(m.box().max.y).toBeCloseTo(1, 4)
  })
  it('refuses other text', () => {
    expect(() => parseMd5Mesh('v 0 0 0')).toThrow('MD5 mesh')
    expect(() => parseMd5Anim('')).toThrow('MD5 animation')
  })
})

describe('catalog', () => {
  it('dumps win over the entries with their type and id, and add new ones', () => {
    const out = mergeDumps({ HAT: [{ cosmeticId: 1, name: 'Old' }] }, [
      { type: 'HAT', cosmetic: { cosmeticId: 1, name: 'New' } },
      { type: 'HAT', cosmetic: { cosmeticId: 3, name: 'Third' } },
      { type: 'PET', cosmetic: {} as never },
    ])
    expect(out).toEqual({ HAT: [{ cosmeticId: 1, name: 'New' }, { cosmeticId: 3, name: 'Third' }] })
  })
  it('an entry without any file stays listed as data', () => {
    const c = buildBadlionCatalog(REGISTRY, {}, new Set())
    expect(c.entries.every((e) => e.kind === 'data' && !e.wearable)).toBe(true)
  })
})

describe('provider', () => {
  beforeEach(async () => {
    store.clear()
    await bp.setup!.disconnect()
    await connect({ objects: objects() }, false)
  })

  it('lists every entry by kind', () => {
    const kinds = Object.fromEntries(bp.items('everything').map((i) => [i.id, bp.entry(i.id)!.kind]))
    expect(kinds).toEqual({
      'hat-1': 'model', 'hat-2': 'image', 'cape-1': 'cape', 'cape-2': 'model', 'wings-1': 'model', 'wings-2': 'dragon', 'sword-1': 'model',
      'shield-1': 'model', 'boots-1': 'model', 'back-1': 'model', 'pet-1': 'model', 'spray-1': 'image', 'aura-1': 'data', 'new_kind-1': 'data',
    })
    expect(item('new_kind-1')).toMatchObject({ category: 'unknown', name: 'New kind 1' })
    // cards show the live model, also where the client has a picture of it
    expect(item('sword-1').thumb).toBeUndefined()
    expect(badlionState.value).toEqual({ connected: true })
    expect(store.size).toBe(0)
  })
  it('draws every 3D entry, alone and worn', async () => {
    const warn = vi.spyOn(console, 'warn')
    for (const i of bp.items('everything').filter((x) => x.render === '3d')) {
      const m = await bp.loadModel(i)
      m.tick(100)
      const size = box(m.object).getSize(new Vector3())
      expect(Math.max(size.x, size.y, size.z), i.id).toBeCloseTo(1.6, 0)
      m.dispose()
      ;(await bp.dressPlayer!([i])).dispose()
    }
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
  it('a hat has its second part and its overlay, sits on the head, and ships its files', async () => {
    const groups = await bp.source!(item('hat-1'))
    expect(groups[0]).toMatchObject({ title: 'Cosmetics catalog', data: { type: 'HAT', cosmeticId: 1 } })
    expect(groups.map((g) => g.title)).toContain('Model settings')
    expect(groups.at(-1)!.data).toMatchObject({ path: expect.any(String), 'Stored size (bytes)': expect.any(Number) })
    const m = await bp.loadModel(item('hat-1'))
    const parts = meshes(m.object)
    expect(parts).toHaveLength(3)
    expect(parts.map((p) => (p.material as MeshLambertMaterial).polygonOffsetFactor).filter((f) => f === -1)).toHaveLength(1)
    expect(m.files.map((f) => f.name).sort()).toEqual(['hat-1.json', 'hat/hat_1-1.avif', 'hat/hat_1.avif', 'hat/models/test_hat.obj', 'hat/models/test_hat/test_hat_top.obj'])
    const worn = await bp.dressPlayer!([item('hat-1')])
    const top = meshes(worn.object).filter((o) => up(o).includes('anchor_head'))
    expect(top).toHaveLength(3)
    expect(up(top[0]!)).toContain('head')
  })
  it('models from the same OBJ file never share what one of them changes or throws away', async () => {
    const [a, b] = [await bp.loadModel(item('hat-1')), await bp.loadModel(item('hat-1'))]
    const [ga, gb] = [a, b].map((m) => meshes(m.object).map((x) => x.geometry))
    for (const g of ga!) expect(gb).not.toContain(g)
    const before = [...gb![0]!.attributes.uv!.array]
    ga![0]!.attributes.uv!.setX(0, 9)
    a.dispose()
    expect([...gb![0]!.attributes.uv!.array]).toEqual(before)
    expect([...meshes((await bp.loadModel(item('hat-1'))).object)[0]!.geometry.attributes.uv!.array]).toEqual(before)
  })
  it('wings and boots come as a mirrored pair', async () => {
    for (const id of ['wings-1', 'boots-1']) {
      const worn = await bp.dressPlayer!([item(id)])
      worn.object.updateMatrixWorld(true)
      const pair = meshes(worn.object).filter((o) => up(o).some((n) => n.startsWith('anchor_')))
      expect(pair, id).toHaveLength(2)
      const signs = pair.map((o) => Math.sign(o.matrixWorld.determinant()))
      expect(signs[0], id).toBe(-signs[1]!)
      const [a, b] = pair.map((o) => new Box3().setFromObject(o))
      expect(a!.min.x, id).toBeCloseTo(-b!.max.x, 3)
    }
  })
  it('swords swap their material, cloaks their elytra', async () => {
    const sword = await bp.loadModel(item('sword-1'))
    expect(sword.variants).toEqual(['Diamond', 'Iron'])
    const before = meshes(sword.object)[0]
    await sword.setVariant!('Iron')
    expect(sword.variant).toBe('Iron')
    expect(meshes(sword.object)).toHaveLength(1)
    expect(meshes(sword.object)[0]).not.toBe(before)
    const cape = await bp.loadModel(item('cape-1'))
    expect(meshes(cape.object)).toHaveLength(1)
    await cape.setVariant!('Elytra')
    expect(meshes(cape.object)).toHaveLength(2)
  })
  it('a modelled cloak hangs at rest and only offers the animation that loops', async () => {
    const m = await bp.loadModel(item('cape-2'))
    expect([...m.states].sort()).toEqual(['dynamic', 'idle'])
    expect(m.state).toBe('idle')
    expect(meshes(m.object)[0]).toBeInstanceOf(SkinnedMesh)
  })
  it('a pet rests on the shoulder without the prop it put away', async () => {
    const m = await bp.loadModel(item('pet-1'))
    expect(m.state).toBe('shoulder')
    // Still framed around its body.
    expect(box(m.object).getCenter(new Vector3()).length()).toBeLessThan(0.1)
    m.setState('air')
    m.setState('nope')
    expect(m.state).toBe('air')
  })
  it('dumps rename what the jars list', async () => {
    const dumps = pickedFolder('dumps', { 'HAT/1.json': JSON.stringify({ cosmeticId: 1, name: 'Renamed Hat', modelName: 'test_hat' }), 'HAT/9.json': '{broken', 'readme.txt': 'x' })
    await connect({ objects: objects(), dumps }, false)
    expect(item('hat-1').name).toBe('Renamed Hat')
    expect(bp.items('hat')).toHaveLength(2)
  })
  it('says what is wrong with a folder', async () => {
    await expect(connect({ objects: [new File(['x'], 'a.txt')] }, false)).rejects.toThrow('no .jar files')
    await expect(connect({ objects: [new File(['x'], 'data0.jar')] }, false)).rejects.toThrow('data0.jar: not a ZIP')
    await expect(connect({ objects: pickedFolder('objects', { 'data1.jar': JARS['data1.jar']! }) }, false)).rejects.toThrow('no Badlion Client cosmetics catalog')
  })
  it('keeps one copy of the cosmetic files when asked, restores it, and Disconnect forgets it', async () => {
    const files = { objects: objects() }
    const size = await bp.setup!.copySize!(files)
    await connect(files, true)
    expect(badlionState.value.remembered).toBe(true)
    const kept = [...store.values()][0] as { jars: { blob: Blob; index: unknown[][] } }
    expect(kept.jars.blob.size).toBe(size)
    expect(kept.jars.index.map((r) => r[0])).not.toContain('assets/minecraft/other/secret.json')

    vi.resetModules()
    const fresh = await import('../../src/providers/badlion')
    expect(fresh.badlionProvider.setup!.needed()).toBe(true)
    await fresh.badlionProvider.load()
    expect(fresh.badlionProvider.setup!.needed()).toBe(false)
    expect(fresh.badlionProvider.items('everything')).toHaveLength(14)
    expect((await fresh.badlionProvider.loadModel(fresh.badlionProvider.itemById!('hat-1')!)).files).toHaveLength(5)
    await fresh.badlionProvider.setup!.disconnect()
    expect(store.size).toBe(0)
    expect(fresh.badlionProvider.setup!.needed()).toBe(true)
  })
})
