import { Box3, Vector3, type Mesh, type Texture } from 'three'
import { getPlainBuffer } from '../../cdn'
import { skinBitmap } from '../../skin'
import { decodeImage } from '../../three/animatedImage'
import type { AnimFile } from '../../three/animation/bedrockAnim'
import { anchorAll, bedrockModel, combineModels } from '../../three/bedrock'
import { EffectPlayer, eventEffectIds, particleCues, type LoadedEffect } from '../../three/effects'
import { fitObject } from '../../three/fit'
import { createTexture, type GeoFile } from '../../three/geoModel'
import { transparentPixel } from '../../three/glow'
import type { Scheme } from '../../three/particles'
import { singleFrame, stackedFrames, type FrameLayout } from '../../three/rig'
import { lunarHashOf } from '../lunar'
import { buildPlayerEmote, loadWorn, type PlayerPart } from '../playerEmote'
import { dressPlayer } from '../lunar/dress'
import { takeCatalog } from '../catalogs'
import { describe } from '../meta'
import { simpleProvider } from '../simple'
import type { DownloadFile, LoadedModel } from '../types'
import { attachPoint, boneHidden, bonePaint, cosmeticUrl, emoteUrl, LABY_CATEGORIES, labyEmoteSequence, labyStates, textureUrl, type LabyCosmetic, type LabyEmote, type LabyEntry, type LabyOptions } from './catalog'

/** Used by most animated textures: the index only names a pace that differs. */
const FRAME_MS = 50
const text = new TextDecoder()
const json = async <T>(url: string) => JSON.parse(text.decode(await getPlainBuffer(url))) as T
const image = decodeImage

export function ratioFrames(bitmap: { width: number; height: number }, ratio: { width: number | string; height: number | string } | undefined, ms: number): FrameLayout {
  const n = ratio ? Math.round((bitmap.height * Number(ratio.width)) / (bitmap.width * Number(ratio.height))) : 1
  return n > 1 ? stackedFrames(n, ms) : singleFrame()
}

/** The texture a cosmetic shows by default: the chosen design, else its own. None: the viewer's skin (Minime), or only particles. */
async function textureBytes(c: LabyCosmetic, o: LabyOptions): Promise<ArrayBuffer | undefined> {
  if (o.texture) return getPlainBuffer(textureUrl(o.texture))
  try {
    return await getPlainBuffer(cosmeticUrl(c, 'texture.png'))
  } catch (e) {
    if (o.skin || c.particles?.length) return undefined
    throw e
  }
}

/** Effect files by the name an animation cues, and the ones their events start (`labymod:<name>`). */
async function loadEffects(c: LabyCosmetic, wanted: string[], colors: string[], own: Texture): Promise<Map<string, LoadedEffect>> {
  const out = new Map<string, LoadedEffect>()
  // The client offers the chosen colours to the particles as `variable.color_0.r`, ...
  const vars = colors.map((hex, i) => ['r', 'g', 'b'].map((ch, k) => `variable.color_${i}.${ch} = ${parseInt(hex.slice(k * 2, k * 2 + 2), 16) / 255};`).join('')).join('')
  const queue = [...wanted]
  for (let id = queue.shift(); id; id = queue.shift()) {
    if (out.has(id)) continue
    const name = id.replace(/^labymod:/, '')
    try {
      const scheme = await json<Scheme>(cosmeticUrl(c, `particles/${encodeURIComponent(name)}.particle.json`))
      const components = scheme.particle_effect.components as Record<string, { creation_expression?: string } | undefined>
      const init = components['minecraft:emitter_initialization']
      components['minecraft:emitter_initialization'] = { ...init, creation_expression: vars + (init?.creation_expression ?? '') }
      const ref = scheme.particle_effect.description.basic_render_parameters?.texture ?? name
      // Without a picture of their own, particles use a corner of the model's.
      const png = await getPlainBuffer(cosmeticUrl(c, `particles/textures/${encodeURIComponent(ref.split('/').pop()!.toLowerCase())}.png`)).catch(() => undefined)
      out.set(id, png ? { scheme, texture: createTexture(await image(png)) } : { scheme, texture: own, shared: true })
      queue.push(...eventEffectIds(scheme))
    } catch (e) {
      // The model is worth showing without its particles.
      console.warn(`Particle effect ${name} couldn't be loaded`, e)
    }
  }
  return out
}

/** Adds the particles the resting animation cues; a trail that only shows while walking plays that instead. */
async function withEffects(m: LoadedModel & { rig: ReturnType<typeof bedrockModel>['rig'] }, c: LabyCosmetic, o: LabyOptions, anim: AnimFile, raw: boolean): Promise<LoadedModel> {
  let meshes = 0
  m.object.traverse((x) => void ((x as Mesh).isMesh && meshes++))
  let cues = particleCues(anim, ['idle'])
  if (!cues.length && !meshes) cues = particleCues(anim, ['moving'])
  const fx = cues.length ? await loadEffects(c, [...new Set(cues.map((q) => q.effect))], o.colors, m.rig.material.map!) : undefined
  let object = m.object
  if (!raw) {
    // Nothing but particles: framed like the player they surround.
    const frame = meshes ? undefined : new Box3(new Vector3(-0.6, 0, -0.6), new Vector3(0.6, 2, 0.6))
    if (frame) {
      m.object.updateMatrixWorld(true)
      for (const l of m.rig.locators?.values() ?? []) frame.expandByPoint(l.getWorldPosition(new Vector3()))
    }
    object = fitObject(m.object, 1.6, frame)
  }
  if (!fx) return { ...m, object, get state() { return m.state } }
  const effects = new EffectPlayer(cues, fx, m.rig.locators ?? new Map(), m.object, new Map(), true)
  m.object.add(effects.object)
  return {
    ...m,
    still: false,
    object,
    get state() {
      return m.state
    },
    tick(ms) {
      m.tick(ms)
      effects.tick(ms)
    },
    dispose() {
      m.dispose()
      effects.dispose()
    },
  }
}

async function cosmeticModel(e: LabyEntry, { raw, slim }: { raw: boolean; slim: boolean }): Promise<LoadedModel> {
  const c = e.cosmetic!
  const o = e.options
  const [geo, animFile, png] = await Promise.all([json<GeoFile>(cosmeticUrl(c, 'geo.json')), json<AnimFile>(cosmeticUrl(c, 'animation.json')).catch((): AnimFile => ({ animations: {} })), textureBytes(c, o)])
  const { file: anim, preferred } = labyStates(animFile)
  // One pair of gloves or shoes is one model drawn on both sides.
  const pair = !!c.mirror && (c.attached_to === 'ARM' || c.attached_to === 'LEG')
  const build = async (right: boolean, copy: boolean) => {
    const bitmap = png ? await image(png) : o.skin ? await createImageBitmap(await skinBitmap()) : await transparentPixel()
    const { part, at } = attachPoint(c, right, slim)
    const scale = c.scale || 1
    return bedrockModel({
      geo,
      bitmap,
      layout: ratioFrames(bitmap, c.frame_aspect_ratio, c.frame_animation_delay || FRAME_MS),
      anim,
      preferred,
      hidden: (name) => boneHidden(name, { texture: o.texture?.uuid, slim, right }),
      paint: (name) => bonePaint(name, o.colors),
      place: (root) => {
        const g = anchorAll(root, part, [at[0] + o.offset[0] * scale, at[1] + o.offset[1] * scale, at[2] + o.offset[2] * scale], scale, c.type !== 'COSMETIC')
        if (copy && (c.mirror_type ?? 'MIRROR') === 'MIRROR') g.scale.x *= -1
        if (copy && c.mirror_type === 'ROTATE') g.rotation.y = Math.PI
      },
      raw,
      fit: false,
    })
  }
  const files = raw ? [] : await sources(e)
  if (pair) return { ...combineModels([await build(false, false), await build(true, true)], raw), files }
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(await withEffects(await build(o.right, false), c, o, anim, raw)), files: { value: files, enumerable: true } }) as LoadedModel
}

/** LabyMod's names for the player's parts; `body` moves the whole player around the middle of the torso. */
const EMOTE_PARTS: Record<PlayerPart, string> = { head: 'head', body: 'chest', arm_right: 'right_arm', arm_left: 'left_arm', leg_right: 'right_leg', leg_left: 'left_leg' }
const WHOLE = { name: 'body', pivot: [0, 17.6, 0] as [number, number, number] }
/** Props are modelled around the player's neck. */
const PROPS_Y = 24

async function emoteModel(e: LabyEmote, wear?: (slim: boolean) => Promise<LoadedModel[]>): Promise<LoadedModel> {
  const [anim, geo, png, model] = await Promise.all([
    json<AnimFile>(emoteUrl(e, 'animation.json')),
    // A few drafts list props that were never uploaded; the player's own moves are worth showing without them.
    e.props ? json<GeoFile>(emoteUrl(e, 'geo.json')).catch(() => undefined) : undefined,
    e.props ? getPlainBuffer(emoteUrl(e, 'texture.png')).catch(() => undefined) : undefined,
    e.playerModel ? json<GeoFile>(emoteUrl(e, 'model_steve.json')).catch(() => undefined) : undefined,
  ])
  if (!anim.animations) throw new Error(`${e.name} is in an old format that Laby Client itself no longer plays`)
  const texture = png && (await image(png))
  const chest = model?.['minecraft:geometry']?.[0]?.bones?.find((b) => b.name === EMOTE_PARTS.head)?.parent === EMOTE_PARTS.body
  return buildPlayerEmote(
    {
      anim,
      sequence: labyEmoteSequence(anim),
      names: EMOTE_PARTS,
      whole: WHOLE,
      parents: chest ? { head: 'body' } : undefined,
      props: geo && texture && { geo, texture, layout: ratioFrames(texture, e.textureRatio, e.textureAnimationDelay || FRAME_MS), y: PROPS_Y, paint: (name) => bonePaint(name, []) },
      files: wear ? [] : await emoteSources(e),
    },
    wear,
  )
}

const emoteSources = (e: LabyEmote) =>
  download(['animation.json', ...(e.props ? ['geo.json', 'texture.png'] : []), ...(e.playerModel ? ['model_steve.json', 'model_alex.json'] : [])].map((f) => [f, getPlainBuffer(emoteUrl(e, f))]))

async function sources(e: LabyEntry): Promise<DownloadFile[]> {
  if (e.emote) return emoteSources(e.emote)
  const c = e.cosmetic!
  return download([
    ['geo.json', getPlainBuffer(cosmeticUrl(c, 'geo.json'))],
    ['animation.json', getPlainBuffer(cosmeticUrl(c, 'animation.json'))],
    ['texture.png', textureBytes(c, e.options)],
  ])
}

/** The files that exist; the others are left out. */
async function download(wanted: [string, Promise<ArrayBuffer | undefined>][]): Promise<DownloadFile[]> {
  const got = await Promise.all(wanted.map(async ([name, p]) => ({ name, data: await p.catch(() => undefined) })))
  return got.flatMap(({ name, data }) => (data ? [{ name, data: new Uint8Array(data) }] : []))
}

export const labyProvider = simpleProvider<LabyEntry>({
  ...describe('laby'),
  categories: LABY_CATEGORIES,
  fields: [
    ['kind', 'Kind', 'multi'],
    ['position', 'Position', 'multi'],
    ['attachedTo', 'Attached to', 'multi'],
    ['animatedTexture', 'Animated texture', 'bool'],
    ['recolorable', 'Recolorable', 'bool'],
    ['props', 'Has props', 'bool'],
    ['draft', 'Draft', 'bool'],
    ['id', 'ID', 'number'],
  ],
  load: () => takeCatalog('laby'),
  image: async (e) => {
    throw new Error(`${e.item.name} has no picture`)
  },
  model: (e, o) => (e.emote ? emoteModel(e.emote) : cosmeticModel(e, o)),
  sources,
  estimate: () => 20_000,
  info: (e) => ({
    ID: String(e.item.fields.id),
    Kind: String(e.item.fields.kind),
    Position: e.item.fields.position as string | undefined,
    'Attached to': e.item.fields.attachedTo as string | undefined,
    'Default colors': e.options.colors.map((c) => `#${c}`).join(', '),
    'Default side': e.options.right ? 'Right' : undefined,
    'Default offset': e.options.offset.some(Boolean) ? `${e.options.offset.join(', ')} px` : undefined,
    "Drawn with the player's skin": e.options.skin ? 'Yes' : undefined,
    'Animated texture': e.item.fields.animatedTexture ? 'Yes' : undefined,
    Draft: e.item.fields.draft ? 'Yes' : undefined,
  }),
  source: (e) => [e.emote ? { title: 'Emotes catalog', data: e.emote } : { title: 'Cosmetics catalog', data: e.cosmetic }],
  repeats: { ID: 'ID', Kind: 'Type', Position: 'Position', 'Attached to': 'Attached to', Draft: 'Draft' },
  emoteCategory: 'emotes',
  async dress(worn, emote) {
    if (emote?.emote) return emoteModel(emote.emote, (slim) => loadWorn(worn, (e) => cosmeticModel(e, { raw: true, slim })))
    const hashOf = await lunarHashOf()
    return dressPlayer(worn.map((e) => ({ kind: 'bedrock', item: e.item, e })), undefined, undefined, hashOf, (w, slim) => cosmeticModel(w.e, { raw: true, slim }))
  },
})
