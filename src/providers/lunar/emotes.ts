import { getFileBuffer, getFileJson, getFileText } from '../../cdn'
import { actionNames, extractAction, parseBobj, type BobjAction, type BobjFile, type BobjMesh } from '../../three/bobj'
import { fitObject } from '../../three/fit'
import { createTexture } from '../../three/geoModel'
import { Emitter, type Scheme } from '../../three/particles'
import type { FnLib } from '../../three/animation/molang'
import { BoxGeometry, CanvasTexture, Euler, Group, Matrix4, Mesh, MeshLambertMaterial, NearestFilter, Object3D, Quaternion, SRGBColorSpace, Vector3, type Texture } from 'three'
import { vanillaImage } from '../../three/vanillaTextures'
import { createPlayer, type Player } from '../../three/player'
import { isSlimSkin, skinBitmap } from '../../skin'
import type { DownloadFile, LoadedModel, Timeline } from '../types'
import type { EmoteDef, EmotesJson } from './catalog'

export const BODY = 'emotes/models/entity/default.bobj'
/** Body config; also declares textures of some props (e.g. popcorn) that emotes.json lacks. */
const BODY_JSON = 'emotes/models/entity/default.json'
const TICK_MS = 50
/** Non-looping emotes hold their last pose this long before restarting. */
const HOLD_TICKS = 20

type HashOf = (rel: string) => string
const strip = (p: string) => p.replace(/^lunar:/, '')

const parsed = new Map<string, Promise<BobjFile>>()
/** Small .bobj files (body, props) are parsed whole and kept. */
function parsedFile(rel: string, hashOf: HashOf): Promise<BobjFile> {
  let p = parsed.get(rel)
  if (!p) {
    p = getFileText(hashOf(rel)).then(parseBobj)
    p.catch(() => parsed.delete(rel))
    parsed.set(rel, p)
  }
  return p
}

export function playerBody(hashOf: HashOf): Promise<BobjFile> {
  return parsedFile(BODY, hashOf)
}

export const SLIM_BODY = 'emotes/models/entity/slim.bobj'

/** The player in the current skin: the slim (Alex) body for slim skins (same armature), else the wide one. */
export async function newPlayer(hashOf: HashOf): Promise<Player> {
  const skin = await skinBitmap()
  let body: BobjFile | undefined
  if (isSlimSkin(skin)) {
    try {
      body = await parsedFile(SLIM_BODY, hashOf)
    } catch {
      body = undefined
    }
  }
  return createPlayer(body ?? (await playerBody(hashOf)), skin)
}

// Actions live in several files (one is 16 MB); each is scanned once for its action names and
// only the needed block is parsed. Bytes come from the hash cache, so re-reads are cheap.
const home = new Map<string, string>()
const scanned = new Set<string>()
const actions = new Map<string, Promise<{ action: BobjAction; text: string; file: string } | undefined>>()

// A page of emote cards asks for the same few files over and over: they stay decoded until that is over.
const texts = new Map<string, { text: Promise<string>; timer: ReturnType<typeof setTimeout> }>()
const KEEP_TEXT = 15_000
function actionText(hash: string) {
  const had = texts.get(hash)
  if (had) clearTimeout(had.timer)
  const text = had?.text ?? getFileText(hash)
  const timer = setTimeout(() => texts.delete(hash), KEEP_TEXT)
  // Node (tests, scripts) shouldn't wait for it.
  ;(timer as unknown as { unref?: () => void }).unref?.()
  texts.set(hash, { text, timer })
  text.catch(() => texts.delete(hash))
  return text
}

export function findAction(name: string, data: EmotesJson, hashOf: HashOf) {
  let p = actions.get(name)
  if (!p) {
    p = (async () => {
      for (const f of [home.get(name), ...data.actions.map(strip)]) {
        if (!f || (scanned.has(f) && home.get(name) !== f)) continue
        const text = await actionText(hashOf(f))
        if (!scanned.has(f)) {
          scanned.add(f)
          for (const n of actionNames(text)) if (!home.has(n)) home.set(n, f)
        }
        if (home.get(name) !== f) continue
        const block = extractAction(text, name)
        if (!block) return undefined
        return { action: parseBobj(block).actions.get(name)!, text: block, file: f }
      }
      return undefined
    })()
    actions.set(name, p)
  }
  return p
}

async function findProp(name: string, data: EmotesJson, hashOf: HashOf): Promise<{ mesh: BobjMesh; file: string } | undefined> {
  // props.bobj (popcorn, armor) is used by emotes but missing from emotes.json's list.
  for (const f of [...data.props.map(strip), 'emotes/models/props.bobj']) {
    let file: BobjFile
    try {
      file = await parsedFile(f, hashOf)
    } catch {
      continue
    }
    const mesh = file.meshes.get(name)
    if (mesh) return { mesh, file: f }
  }
  return undefined
}

const bitmaps = new Map<string, Promise<ImageBitmap>>()
function bitmapOf(rel: string, hashOf: HashOf) {
  let p = bitmaps.get(rel)
  if (!p) {
    p = getFileBuffer(hashOf(rel)).then((b) => createImageBitmap(new Blob([b])))
    bitmaps.set(rel, p)
  }
  return p
}

/** Plays an emote looping (or hold-and-restart) and exposes its timeline. */
export function emoteTimeline(durationTicks: number, looping: boolean, apply: (tick: number) => void) {
  // Unset until the first tick (a seek soon after page load can make it negative).
  let start: number | undefined
  let last = 0
  let paused = false
  let current = 0
  const timeline: Timeline = {
    duration: durationTicks / 20,
    get time() {
      return current / 20
    },
    get paused() {
      return paused
    },
    set paused(v) {
      if (v === paused) return
      paused = v
      // Resume from where it stopped.
      if (!v) start = last - current * TICK_MS
    },
    seek(s) {
      current = Math.min(Math.max(s * 20, 0), durationTicks)
      start = last - current * TICK_MS
      apply(current)
    },
  }
  const tick = (ms: number) => {
    last = ms
    start ??= ms
    if (!paused) {
      const t = (ms - start) / TICK_MS
      current = looping ? t % durationTicks : Math.min(t % (durationTicks + HOLD_TICKS), durationTicks)
    }
    apply(current)
  }
  return { timeline, tick }
}

/** Everything an emote is made of: action block, props (+ textures), and the source files for download. */
export async function emoteSources(em: EmoteDef, data: EmotesJson, hashOf: HashOf) {
  const [found, bodyBuf] = await Promise.all([findAction('emote_' + em.name, data, hashOf), getFileBuffer(hashOf(BODY))])
  const files: DownloadFile[] = [{ name: 'default.bobj', data: new Uint8Array(bodyBuf) }]
  if (found) files.push({ name: `${em.name}.bobj`, data: new TextEncoder().encode(found.text) })
  const props: { mesh: BobjMesh; texRel?: string; showAt: number }[] = []
  const bodyMeshes = em.meshes?.length ? ((await getFileJson<{ meshes?: EmotesJson['meshes'] }>(hashOf(BODY_JSON)).catch(() => ({}))) as { meshes?: EmotesJson['meshes'] }).meshes ?? {} : {}
  const addFile = async (rel: string) => {
    const name = rel.split('/').pop()!
    if (!files.some((f) => f.name === name)) files.push({ name, data: new Uint8Array(await getFileBuffer(hashOf(rel))) })
  }
  for (const m of em.meshes ?? []) {
    const prop = await findProp(m.name, data, hashOf)
    if (!prop) continue
    const texture = data.meshes[m.name]?.texture ?? bodyMeshes[m.name]?.texture
    const texRel = texture && texture.startsWith('lunar:') ? strip(texture) : undefined
    props.push({ mesh: prop.mesh, texRel, showAt: m.show_at })
    await addFile(prop.file)
    if (texRel) await addFile(texRel)
  }
  return { found, files, props }
}

interface MorphEntry {
  morph: string
  bone?: string
  start?: number
  length?: number
  translate?: number[]
  rotation?: number[]
  scale?: number[]
}

const NO_LIB: FnLib = new Map()
let particleCfg: Promise<Record<string, { morphs?: MorphEntry[] }>> | undefined
const schemes = new Map<string, Promise<Scheme | undefined>>()
const loadScheme = (name: string, hashOf: HashOf) => {
  let p = schemes.get(name)
  if (!p) {
    // hashOf throws for a scheme missing from the CDN; inside the promise so the emote loads without it.
    p = Promise.resolve()
      .then(() => getFileJson<Scheme>(hashOf(`particles/schemes/${name}.particle.json`)))
      .catch(() => undefined)
    schemes.set(name, p)
  }
  return p
}

/**
 * Textures of the vanilla particle atlas (and blocks/items) aren't on the CDN: the atlas has a Lunar copy,
 * dirt/snow/snowball get drawn stand-ins (vanillaTextures.ts), anything else is a plain tint.
 */
async function particleTexture(ref: string, hashOf: HashOf): Promise<Texture | undefined> {
  const rel = ref.startsWith('lunar:') ? strip(ref) : ref === 'textures/particle/particles' ? 'particles/textures/default_particles.webp' : ''
  try {
    const stand = rel ? undefined : vanillaImage(ref)
    if (stand) return createTexture(await createImageBitmap(stand))
    return createTexture(rel ? await bitmapOf(rel, hashOf) : await solidBitmap())
  } catch {
    return undefined
  }
}
const solidBitmap = () => {
  const c = new OffscreenCanvas(4, 4)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, 4, 4)
  return createImageBitmap(c)
}

export interface Effects {
  object: Group
  /** Advance to the emote's `tick` (ticks, 20/s); jumps and loops reset the particles. */
  update(tick: number): void
  dispose(): void
}

/** Particle effects of an emote, on the player's bones. */
export function emoteEffects(em: EmoteDef, hashOf: HashOf, player: Player, durationTicks: number): Promise<Effects | undefined> {
  return morphEffects(em, hashOf, player.object, (name) => player.skel.bones.get(name), durationTicks)
}

/** A cosmetic's particle effect: an entry of particles/configuration.json, repeated every `ticks`. */
export interface Morph {
  name: string
  ticks: number
}
/**
 * Cosmetics' effects hang from the end of the body bone (the chest), not its start (the hips): only there do
 * the wings' sparkles touch the wings and the flames come out under a jetpack.
 */
const BODY_LENGTH = 0.375
const BODY_START = 0.75

/** Particle effects of a worn cosmetic, following the player's bones. */
export function wornEffects(morph: Morph, hashOf: HashOf, player: Player): Promise<Effects | undefined> {
  const bone = (name: string) => {
    const b = player.skel.bones.get(name)
    if (!b || name !== 'body') return b
    const end = new Object3D()
    end.position.y = BODY_LENGTH
    b.add(end)
    return end
  }
  return morphEffects({ morph: morph.name }, hashOf, player.object, bone, morph.ticks, true)
}

/** Particle effects of a cosmetic shown without a player: `space` is player space (blocks, feet at 0, facing +z). */
export function loneEffects(morph: Morph, hashOf: HashOf, space: Object3D): Promise<Effects | undefined> {
  // The body bone at rest: its z points backwards.
  const body = new Object3D()
  body.position.y = BODY_START + BODY_LENGTH
  body.rotation.y = Math.PI
  space.add(body)
  return morphEffects({ morph: morph.name }, hashOf, space, (name) => (name === 'body' ? body : undefined), morph.ticks, true)
}

/**
 * The `morph` entries from particles/configuration.json (scheme + bone + start/length), or `particleEffect`.
 * The particles are drawn in `space` (add `object` to it). With `repeat` the entries' times start over every
 * `durationTicks` while the particles in the air live on.
 */
async function morphEffects(
  em: Pick<EmoteDef, 'morph' | 'particleEffect'>,
  hashOf: HashOf,
  space: Object3D,
  boneOf: (name: string) => Object3D | undefined,
  durationTicks: number,
  repeat = false,
): Promise<Effects | undefined> {
  const entries: { scheme: string; bone: string; start: number; end: number; local: Matrix4 }[] = []
  // Blockbuster block morphs ({Block:"minecraft:grass"}): a block held on a bone for a while.
  const blockEntries: { block: string; bone: string; start: number; end: number; local: Matrix4 }[] = []
  const toLocal = (m: MorphEntry) => {
    const t = m.translate ?? [0, 0, 0]
    const r = m.rotation ?? [0, 0, 0]
    const sc = m.scale ?? [1, 1, 1]
    const q = new Quaternion().setFromEuler(new Euler((r[0]! * Math.PI) / 180, (r[1]! * Math.PI) / 180, (r[2]! * Math.PI) / 180, 'ZYX'))
    return new Matrix4().compose(new Vector3(t[0], t[1], t[2]), q, new Vector3(sc[0], sc[1], sc[2]))
  }
  try {
    if (em.morph) {
      particleCfg ??= getFileJson(hashOf('particles/configuration.json'))
      for (const m of (await particleCfg)[em.morph]?.morphs ?? []) {
        const scheme = /Scheme:"([^"]+)"/.exec(m.morph)?.[1]
        const block = /Block:"minecraft:(\w+)"/.exec(m.morph)?.[1]
        if (block) blockEntries.push({ block, bone: m.bone ?? 'anchor', start: m.start ?? 0, end: (m.start ?? 0) + (m.length ?? durationTicks), local: toLocal(m) })
        if (!scheme) continue
        entries.push({ scheme, bone: m.bone ?? 'anchor', start: m.start ?? 0, end: (m.start ?? 0) + (m.length ?? durationTicks), local: toLocal(m) })
      }
    }
    if (em.particleEffect) entries.push({ scheme: em.particleEffect, bone: '', start: 0, end: durationTicks, local: new Matrix4() })
  } catch (e) {
    console.warn('particle config', e)
  }
  if (!entries.length && !blockEntries.length) return undefined
  const object = new Group()
  const inv = new Matrix4()
  const emitters: { e: Emitter; start: number; end: number }[] = []
  for (const en of entries) {
    const scheme = await loadScheme(en.scheme, hashOf)
    if (!scheme) continue
    const render = scheme.particle_effect.description.basic_render_parameters
    const boneName = en.bone || render.bone || 'anchor'
    const bone = boneOf(boneName)
    if (!bone) continue
    const tex = await particleTexture(render.texture, hashOf)
    const out = new Matrix4()
    // Emitter transform in the player's own space (the particle group is a child of `space`).
    const e = new Emitter(scheme, NO_LIB, tex, () => {
      inv.copy(space.matrixWorld).invert()
      return out.copy(inv).multiply(bone.matrixWorld).multiply(en.local)
    })
    object.add(e.object)
    emitters.push({ e, start: en.start, end: en.end })
  }
  const blocks: { mesh: Mesh; bone: Object3D; local: Matrix4; start: number; end: number }[] = []
  for (const b of blockEntries) {
    const bone = boneOf(b.bone)
    if (!bone) continue
    const mesh = blockMesh(b.block)
    mesh.matrixAutoUpdate = false
    mesh.visible = false
    object.add(mesh)
    blocks.push({ mesh, bone, local: b.local, start: b.start, end: b.end })
  }
  if (!emitters.length && !blocks.length) return undefined
  let last = -1
  let cycle = 0
  const blockInv = new Matrix4()
  return {
    object,
    update(tick) {
      const at = repeat ? tick % durationTicks : tick
      if (blocks.length) blockInv.copy(space.matrixWorld).invert()
      for (const b of blocks) {
        b.mesh.visible = at >= b.start && at < b.end
        if (b.mesh.visible) b.mesh.matrix.copy(blockInv).multiply(b.bone.matrixWorld).multiply(b.local)
      }
      const dt = (tick - last) / 20
      if (last < 0 || dt < 0 || dt > 0.5) for (const x of emitters) x.e.reset()
      const step = last < 0 || dt < 0 || dt > 0.5 ? 0 : dt
      last = tick
      // One-shot emitters (a jetpack's burst) fire again every cycle, even when no frame falls between two.
      const c = repeat ? Math.floor(tick / durationTicks) : 0
      if (c !== cycle) for (const x of emitters) x.e.setEnabled(false)
      cycle = c
      for (const x of emitters) {
        x.e.setEnabled(at >= x.start && at < x.end)
        x.e.step(step)
      }
    },
    dispose: () => {
      emitters.forEach((x) => x.e.dispose())
      for (const b of blocks) {
        b.mesh.geometry.dispose()
        for (const m of b.mesh.material as MeshLambertMaterial[]) {
          m.map?.dispose()
          m.dispose()
        }
      }
    },
  }
}

/** A one-block cube with the stand-in textures (grass: grass top, dirt bottom, grass sides). */
function blockMesh(block: string): Mesh {
  const face = (name: string) => {
    const img = vanillaImage(name)
    const tex = img ? new CanvasTexture(img as unknown as HTMLCanvasElement) : null
    if (tex) {
      tex.magFilter = NearestFilter
      tex.colorSpace = SRGBColorSpace
    }
    return new MeshLambertMaterial({ map: tex, color: tex ? 0xffffff : 0x8a6a4a })
  }
  const grass = block === 'grass' || block === 'grass_block'
  const side = face(grass ? 'grass_side' : block)
  const top = grass ? face('grass_top') : side
  const bottom = grass ? face('dirt') : side
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z
  return new Mesh(new BoxGeometry(1, 1, 1), [side, side, top, bottom, side, side])
}

export async function loadEmote(em: EmoteDef, data: EmotesJson, hashOf: HashOf): Promise<LoadedModel> {
  const [player, { found, files, props: parts }] = await Promise.all([newPlayer(hashOf), emoteSources(em, data, hashOf)])
  const props: { mesh: { visible: boolean }; showAt: number }[] = []
  for (const p of parts) {
    const tex = p.texRel ? await bitmapOf(p.texRel, hashOf) : await skinBitmap()
    props.push({ mesh: player.addMesh(p.mesh, tex), showAt: p.showAt })
  }
  const action = found?.action
  const duration = Math.max(em.duration, action?.length ?? 0) || 1
  const effects = await emoteEffects(em, hashOf, player, duration)
  if (effects) player.object.add(effects.object)
  const apply = (tick: number) => {
    player.pose(action, tick)
    for (const p of props) p.mesh.visible = tick >= p.showAt
    if (effects) {
      player.object.updateMatrixWorld(true)
      effects.update(tick)
    }
  }
  apply(0)
  // The player faces +z; the camera looks from -z.
  player.object.rotation.y = Math.PI
  const object = fitObject(player.object)
  const { timeline, tick } = emoteTimeline(duration, !!em.looping, apply)
  return {
    object,
    files,
    frames: 1,
    states: [],
    state: '',
    setState() {},
    timeline,
    tick,
    dispose() {
      effects?.dispose()
      player.dispose()
    },
  }
}
