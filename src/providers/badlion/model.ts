// Badlion's OBJ and MD5 models, assembled and placed on the player.
import { Box3, Group, Mesh, Quaternion, Vector3, type BufferAttribute, type MeshLambertMaterial, type Object3D } from 'three'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { maskOf } from '../../three/alphaMask'
import { decodeFrames, mimeOf } from '../../three/animatedImage'
import { anchorAll, type Part } from '../../three/bedrock'
import { disposeObject, fitObject } from '../../three/fit'
import { createMaterial, createTexture, type GeoFile } from '../../three/geoModel'
import { buildMd5, parseMd5Anim, parseMd5Mesh, type Md5Anim } from '../../three/md5'
import { buildRig, finish, frameAt, showFrame } from '../../three/rig'
import { CAPE_GEO, CAPE_ON_PLAYER, DRAGON_WING_ANIM, dragonWingGeo } from '../lunar'
import type { LoadedModel } from '../types'
import type { BadlionEntry, ModelDef } from './catalog'

export type ReadFile = (path: string) => Promise<ArrayBuffer>

/** One texture with its frames, shared by every mesh drawn with it. */
interface Surface {
  material: MeshLambertMaterial
  frames: number
  tick(ms: number): void
  dispose(): void
}
async function surface(read: ReadFile, path: string, o: { over?: boolean; transparent?: boolean } = {}): Promise<Surface> {
  const { bitmap, layout } = await decodeFrames(await read(path), mimeOf(path))
  const texture = createTexture(bitmap)
  const material = createMaterial(texture)
  if (o.transparent) {
    material.transparent = true
    material.alphaToCoverage = false
    material.alphaTest = 0.02
  }
  // A second layer lies on the first one's faces and has to win.
  if (o.over) material.polygonOffsetFactor = material.polygonOffsetUnits = -1
  texture.repeat.set(1 / layout.cols, 1 / layout.rows)
  let last = -1
  const tick = (ms: number) => {
    const f = layout.count > 1 ? frameAt(layout, ms) : 0
    if (f !== last) showFrame(texture, layout, (last = f))
  }
  tick(0)
  return {
    material,
    frames: layout.count,
    tick,
    dispose() {
      bitmap.close()
      texture.dispose()
      material.dispose()
    },
  }
}

interface Shape {
  object: Object3D
  pose?(anim: Md5Anim | undefined, s: number): void
}
/** Parsed OBJ files, the last ones used: hundreds of items share a few models. */
const parsed = new Map<string, { text: string; object: Object3D }>()
const KEEP_PARSED = 40
function parseObj(path: string, text: string): Object3D {
  let hit = parsed.get(path)
  // An object with line elements would be drawn as lines altogether.
  if (hit?.text !== text) hit = { text, object: new OBJLoader().parse(text.replace(/^l .*$/gm, '')) }
  parsed.delete(path)
  parsed.set(path, hit!)
  if (parsed.size > KEEP_PARSED) parsed.delete(parsed.keys().next().value!)
  // Every user disposes of its own geometry.
  const copy = hit!.object.clone()
  copy.traverse((o) => o instanceof Mesh && (o.geometry = o.geometry.clone()))
  return copy
}

/** Parsed once, built as often as it is drawn (both wings). */
function shapeOf(path: string, text: string, def: ModelDef): (material: MeshLambertMaterial) => Shape {
  if (path.endsWith('.md5mesh')) {
    const mesh = parseMd5Mesh(text)
    return (material) => buildMd5(mesh, material)
  }
  return (material) => {
    const object = parseObj(path, text)
    object.traverse((o) => {
      if (!(o instanceof Mesh)) return
      o.material = material
      const uv = o.geometry.attributes.uv as BufferAttribute | undefined
      // These files count v from the top, like our textures; the ones that count from the bottom are marked.
      if (uv && def.flipUVs) for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
    })
    return { object }
  }
}

/**
 * A light blade whose sides are left empty in the texture, for the client to draw. Only the cap at its end has the
 * colour, so the sides take that.
 */
export function fillBeam(object: Object3D) {
  object.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const { position: pos, uv } = o.geometry.attributes as { position: BufferAttribute; uv?: BufferAttribute }
    const mask = maskOf((o.material as MeshLambertMaterial).map?.image as ImageBitmap | undefined)
    if (!uv || !mask || o.geometry.index) return
    const wrap = (x: number, n: number) => Math.min(n - 1, Math.floor((x - Math.floor(x)) * n))
    const faces = Array.from({ length: Math.floor(pos.count / 3) }, (_, f) => {
      const mean = (get: (i: number) => number) => (get(f * 3) + get(f * 3 + 1) + get(f * 3 + 2)) / 3
      const [u, v] = [mean((i) => uv.getX(i)), mean((i) => uv.getY(i))]
      return { f, u, v, at: new Vector3(mean((i) => pos.getX(i)), mean((i) => pos.getY(i)), mean((i) => pos.getZ(i))), empty: mask.alpha[wrap(v, mask.h) * mask.w + wrap(u, mask.w)]! < 5 }
    })
    const drawn = faces.filter((x) => !x.empty)
    if (!drawn.length || drawn.length === faces.length) return
    // The hilt is most of what is drawn; the cap is what is furthest from it.
    const hilt = drawn.reduce((sum, x) => sum.add(x.at), new Vector3()).divideScalar(drawn.length)
    const cap = drawn.reduce((a, b) => (b.at.distanceTo(hilt) > a.at.distanceTo(hilt) ? b : a))
    for (const x of faces) if (x.empty) for (let k = 0; k < 3; k++) uv.setXY(x.f * 3 + k, cap.u, cap.v)
  })
}

export interface Place {
  part: Part
  /** On the player, in blocks (y up from the feet, front +z, right arm at -x). */
  at: [number, number, number]
  scale: number
  /** Turn before it is put there (degrees, XYZ). */
  turn?: [number, number, number]
  mirror?: boolean
  /** Drawn at its own size, not grown to clear the skin's outer layer. */
  ownSize?: boolean
}

const PX = 1 / 16
const HEAD = new Set(['HAT', 'EARS', 'EYES', 'NOSE', 'MOUTH', 'MASK', 'BANDANA'])
/** Shown from behind on their own: that is the side they are made for. */
const BACKWARDS = new Set(['CAPE', 'WINGS', 'BACK', 'TAIL'])
const HELD = new Set(['SWORD', 'BOW', 'SHIELD'])

/**
 * Where a model goes. Head and neck models are laid out around the neck in pixels; for the others the client
 * has its own numbers (`scale` 0 stands for them), which aren't in any file: these were fitted by eye.
 */
export function placesOf(e: BadlionEntry, box: Box3): Place[] {
  const def = e.parts[0]!.def
  const scale = Math.abs(def.scale || PX)
  const own = e.raw.sizingData?.scale || 1
  const size = own > 0 ? own : 1 + own
  if (HEAD.has(e.type)) return [{ part: 'head', at: [0, 1.5, 0], scale: scale * size }]
  const sizing = def.sizingData ?? {}
  switch (e.type) {
    case 'NECK':
      return [{ part: 'body', at: [0, 1.5, 0], scale }]
    case 'BELT':
      return [{ part: 'body', at: [0, 0.81, -2 * PX], scale }]
    case 'TAIL':
      return [{ part: 'body', at: [0, def.translation ? 1.5 : 13 * PX, -2 * PX], scale }]
    case 'BACK':
      // Most are laid out from the feet up, like the player; the others around their own middle.
      if (box.max.y <= 20) return [{ part: 'body', at: [0, 18 * PX, -2 * PX], scale: PX }]
      // A negative scale is taken off the default one; 1.25 puts the straps (24 px up) on the shoulders for both.
      return [{ part: 'body', at: [0, 1.25, -0.08], scale: def.scale && def.scale < 0 ? PX + def.scale : PX }]
    case 'CAPE':
      return [{ part: 'body', at: [0, 1.45, -2.2 * PX], scale: PX }]
    case 'WINGS':
      return [false, true].map((mirror) => ({ part: 'body', at: [mirror ? 0.06 : -0.06, 1.25, -2.4 * PX], scale: 0.1, turn: [0, mirror ? 25 : -25, 0], mirror, ownSize: true }))
    case 'ARM_BAND':
      return [{ part: 'rightarm', at: [-6 * PX, 18 * PX, 0], scale: PX }]
    case 'BOOTS':
      return [-1, 1].map((x) => ({ part: x < 0 ? 'rightleg' : 'leftleg', at: [x * 2 * PX, 0, 0], scale: PX, mirror: x > 0 }))
    case 'SHIELD':
      return [{ part: 'leftarm', at: [8.5 * PX, 0.05 + 2 * (sizing.offsetY ?? 0), 0], scale: 0.125 * (sizing.scale ?? 1), turn: [0, def.shieldModelData?.inverted ? -90 : 90, 0], ownSize: true }]
    case 'SWORD':
      return [{ part: 'rightarm', at: [-6 * PX, 11.5 * PX, 0.4], scale: 0.42, turn: [65, 0, 0], ownSize: true }]
    case 'BOW':
      return [{ part: 'rightarm', at: [-6 * PX, 11 * PX, 0], scale: 0.42, turn: [0, 180, 0], ownSize: true }]
    case 'PET':
      return e.raw.petData?.onHead ? [{ part: 'head', at: [0, 2, 0], scale: 0.09, ownSize: true }] : [{ part: 'body', at: [-6 * PX, 1.5, 0], scale: 0.09, ownSize: true }]
  }
  return [{ part: 'body', at: [0, 0, 0], scale: PX }]
}

/** The transform `models.json` gives a model, in blocks, around where it is put. */
function own(def: ModelDef, scale: number, shape: Object3D): Object3D {
  const g = new Group()
  g.add(shape)
  g.scale.setScalar(scale)
  if (def.translation) g.position.set(def.translation.x, def.translation.y, def.translation.z)
  const r = def.rotation
  const axis = r && new Vector3(r.y, r.z, r.w)
  if (r?.x && axis!.lengthSq()) g.quaternion.copy(new Quaternion().setFromAxisAngle(axis!.normalize(), (r.x * Math.PI) / 180))
  return g
}

/** Which animation a model rests in: standing on a shoulder, hanging straight, wings beating. */
const RESTING = ['idle', 'shoulder', 'animation', 'flapping', 'dynamic']

async function meshModel(e: BadlionEntry, read: ReadFile, raw: boolean): Promise<LoadedModel> {
  const text = async (path: string) => new TextDecoder().decode(await read(path))
  const parts = e.overlay ? [...e.parts, ...e.parts.slice(0, 1).map((p) => ({ ...p, texture: e.overlay! }))] : e.parts
  const surfaces = new Map<string, Surface>()
  const [texts, anims] = await Promise.all([
    Promise.all(parts.map((p) => text(p.path))),
    // An animation this parser can't read leaves the model standing still.
    Promise.all(e.anims.map(async (a) => [a.name, parseMd5Anim(await text(a.path))] as const).map((p) => p.catch(() => undefined))),
    ...[...new Set(parts.map((p) => p.texture))].map(async (t) => void surfaces.set(t, await surface(read, t, { over: t === e.overlay, transparent: e.raw.transparent || e.raw.itemData?.beam }))),
  ])
  const clips = new Map(anims.filter((a) => !!a))
  // A cloak's files go from hanging to lifted: at rest it hangs, and only the one that comes back down can loop.
  const hanging = e.type === 'CAPE' ? clips.get('rect') : undefined
  if (hanging) {
    clips.delete('rect')
    clips.delete('curved')
    clips.set('idle', { ...hanging, frames: hanging.frames.slice(0, 1) })
  }
  const makers = parts.map((p, i) => shapeOf(p.path, texts[i]!, p.def))
  const shapes: Shape[] = []
  const object = new Group()
  const held = HELD.has(e.type)
  const probe = makers[0]!(surfaces.get(parts[0]!.texture)!.material).object
  const places = placesOf(e, new Box3().setFromObject(probe))
  disposeObject(probe)
  for (const place of !raw && held ? places.slice(0, 1) : places) {
    const inner = new Group()
    parts.forEach((p, i) => {
      const shape = makers[i]!(surfaces.get(p.texture)!.material)
      if (e.raw.itemData?.beam && e.raw.itemData.beamColor?.alpha) fillBeam(shape.object)
      shapes.push(shape)
      // The scale of a part counts against the main one's.
      const k = p.def.scale && parts[0]!.def.scale ? Math.abs(p.def.scale / parts[0]!.def.scale) : 1
      inner.add(own(p.def, place.scale * k, shape.object))
    })
    if (!raw && held) {
      // Shields show their design, swords and bows their side.
      inner.rotation.y = e.type !== 'SHIELD' ? Math.PI / 2 : e.parts[0]!.def.shieldModelData?.inverted ? 0 : Math.PI
      object.add(inner)
      continue
    }
    if (place.turn) inner.rotation.set(...(place.turn.map((d) => (d * Math.PI) / 180) as [number, number, number]))
    const side = new Group()
    side.add(inner)
    // Mirrored last, so a mirrored copy's own turn is mirrored with it.
    const holder = new Group()
    holder.add(side)
    const g = anchorAll(holder, place.part, place.at, 1, place.ownSize)
    if (place.mirror) {
      side.scale.x = -1
      inner.rotation.y *= -1
    }
    object.add(g)
  }
  const states = [...clips.keys()]
  let state = RESTING.find((s) => clips.has(s)) ?? states[0] ?? ''
  const tick = (ms: number) => {
    for (const s of surfaces.values()) s.tick(ms)
    for (const s of shapes) s.pose?.(clips.get(state), ms / 1000)
  }
  tick(0)
  if (!raw && !BACKWARDS.has(e.type) && !held) object.rotation.y = Math.PI
  return {
    object: raw ? object : fitObject(object),
    files: [],
    frames: Math.max(...[...surfaces.values()].map((s) => s.frames)),
    states,
    get state() {
      return state
    },
    setState(s) {
      if (clips.has(s)) state = s
    },
    tick,
    dispose() {
      disposeObject(object)
      for (const s of surfaces.values()) s.dispose()
    },
  }
}

/** Vanilla's elytra wing (10x20x2, swollen by a pixel, 24x22 px of texture), folded on the back. */
const ELYTRA: GeoFile = {
  'minecraft:geometry': [
    {
      description: { texture_width: 24, texture_height: 22 },
      bones: [
        { name: 'bipedBody', pivot: [0, 24, 0] },
        { name: 'elytra_left', parent: 'bipedBody', pivot: [5, 24, -2], rotation: [-15, 0, 15], cubes: [{ origin: [-5, 4, -4], size: [10, 20, 2], uv: [0, 0], inflate: 1 }] },
        { name: 'elytra_right', parent: 'bipedBody', pivot: [-5, 24, -2], rotation: [-15, 0, -15], cubes: [{ origin: [-5, 4, -4], size: [10, 20, 2], uv: [0, 0], inflate: 1, mirror: true }] },
      ],
    },
  ],
}

async function capeModel(read: ReadFile, path: string, elytra: boolean, raw: boolean, over = false): Promise<LoadedModel> {
  const { bitmap, layout } = await decodeFrames(await read(path), mimeOf(path))
  const geo: GeoFile = structuredClone(elytra ? ELYTRA : raw ? CAPE_ON_PLAYER : CAPE_GEO)
  // The cape is the top left of a sheet 22 px wide whose lower rows are for the client's capes with a hood.
  const d = geo['minecraft:geometry']![0]!.description!
  if (!elytra) d.texture_height = (22 * (bitmap.height / layout.rows)) / (bitmap.width / layout.cols)
  const rig = buildRig(geo, bitmap, layout, [], { raw })
  if (over) rig.material.polygonOffsetFactor = rig.material.polygonOffsetUnits = -1
  return finish(rig)
}

/** Loads one texture variant of an entry. */
export async function loadBadlion(e: BadlionEntry, read: ReadFile, variant: string, raw: boolean): Promise<LoadedModel> {
  const t = e.textures.find((x) => x.name === variant) ?? e.textures[0]!
  if (e.kind === 'cape') {
    const elytra = t.name === 'Elytra'
    const m = await capeModel(read, t.path, elytra, raw)
    if (!e.overlay || elytra) return m
    const over = await capeModel(read, e.overlay, false, raw, true)
    const object = new Group()
    object.add(m.object, over.object)
    return { ...m, still: m.still && over.still, object, tick: (ms) => (m.tick(ms), over.tick(ms)), dispose: () => (m.dispose(), over.dispose()) }
  }
  if (e.kind === 'dragon') {
    // The ender dragon's own texture sheet, as Lunar's dragon wings have.
    const { bitmap, layout } = await decodeFrames(await read(t.path), mimeOf(t.path))
    return finish(
      buildRig(dragonWingGeo(), bitmap, layout, [], {
        animFile: DRAGON_WING_ANIM,
        lib: new Map(),
        preferred: ['main'],
        raw,
        prep: (root) => (raw ? (root.scale.z *= -1) : (root.scale.x *= -1)),
      }),
    )
  }
  // Another material is another texture on the same model.
  const from = e.textures[0]!.path
  return meshModel(t.path === from ? e : { ...e, parts: e.parts.map((p) => (p.texture === from ? { ...p, texture: t.path } : p)) }, read, raw)
}
