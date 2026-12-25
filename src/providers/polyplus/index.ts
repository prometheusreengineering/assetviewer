import { unzipSync } from 'fflate'
import { Group, type Object3D } from 'three'
import { getFreshBuffer, getUrlBuffer } from '../../cdn'
import { normalizeAnims, type AnimFile } from '../../three/animation/bedrockAnim'
import { anchorAll, anchorLegs, bedrockModel, stackOf, type Part } from '../../three/bedrock'
import { addGlowLayer } from '../../three/glow'
import type { GeoFile } from '../../three/geoModel'
import type { Paint } from '../../three/paint'
import { buildRig, finish } from '../../three/rig'
import { simpleProvider, urlCache } from '../simple'
import type { DownloadFile, LoadedModel } from '../types'
import { lunarHashOf } from '../lunar'
import { buildPlayerEmote, loadWorn, type PlayerPart } from '../playerEmote'
import { dressPlayer } from '../lunar/dress'
import { buildPolyCatalog, INDEX_URL, POLY_CATEGORIES, type PolyEntry, type PolyFile, type PolyVariant } from './catalog'

/** PolyPlus steps texture sheets every 0.2 s, cape sheets every 0.1 s unless the file name says otherwise. */
const SHEET_MS = 200
const CAPE_MS = 100
const text = new TextDecoder()
const covers = urlCache(getUrlBuffer, () => 'image/png')

/** A bundle's files by base name (macOS metadata left out); a plain PNG is a bundle of one. */
export function readBundle(url: string, buf: ArrayBuffer): Map<string, Uint8Array> {
  const bytes = new Uint8Array(buf)
  const name = url.split('?')[0]!.split('/').pop()!
  if (!/\.zip$/i.test(name)) return new Map([[name, bytes]])
  const out = new Map<string, Uint8Array>()
  for (const [path, data] of Object.entries(unzipSync(bytes))) {
    if (path.endsWith('/') || path.split('/').some((p) => p.startsWith('._') || p === '__MACOSX')) continue
    out.set(path.split('/').pop()!, data)
  }
  return out
}
const loadBundle = async (f: PolyFile) => readBundle(f.url, await getUrlBuffer(f.url))
const bitmap = (data: Uint8Array) => createImageBitmap(new Blob([data.slice()], { type: 'image/png' }))
const find = (files: Map<string, Uint8Array>, test: (name: string) => boolean) => [...files].find(([n]) => test(n.toLowerCase()))
const json = <T>(data: Uint8Array) => JSON.parse(text.decode(data)) as T

const isGlow = (n: string) => /[._](glow|emissive)\.png$/.test(n)
/** The animation file of a bundle: PolyPlus takes any JSON that isn't one of its other kinds. */
const isAnim = (n: string) => n.endsWith('.json') && !/\.(geo|emote|animation_controllers)\.json$/.test(n) && n !== 'pet.json' && n !== 'manifest.json'

/** `orb.glow15`, `left_wing_glow.15`: block light 0-15. */
export function glowOf(bone: string): Paint | undefined {
  const m = /[._]glow\.?(\d+)/i.exec(bone)
  return m ? { glow: Math.min(15, Number(m[1])) / 15 } : undefined
}

const SLOT_PART: Record<string, Part> = { hat: 'head', glasses: 'head', left_hand: 'leftarm', right_hand: 'rightarm' }
/** A cape in the vanilla 64x32 layout, drawn like Lunar's (its 22x17 box is the same part of the sheet). */
const capeGeo = (raw: boolean): GeoFile => ({
  'minecraft:geometry': [
    {
      description: { texture_width: 64, texture_height: 32 },
      bones: [
        raw
          ? { name: 'bipedBody', pivot: [0, 24, -2.4], rotation: [-6, 0, 0], cubes: [{ origin: [-5, 8, -3.4], size: [10, 16, 1], uv: [0, 0] }] }
          : { name: 'cape', cubes: [{ origin: [-5, 0, -1], size: [10, 16, 1], uv: [0, 0] }] },
      ],
    },
  ],
})

async function capeModel(files: Map<string, Uint8Array>, raw: boolean): Promise<LoadedModel> {
  const still = find(files, (n) => n.endsWith('.png') && !isGlow(n))
  if (!still) throw new Error('This cape has no texture')
  const sheet = find(files, (n) => n.endsWith('.sheet'))
  const image = await bitmap(sheet?.[1] ?? still[1])
  const geo = capeGeo(raw)
  const pace = Number(/\.(\d{1,6})ms\.sheet$/i.exec(sheet?.[0] ?? '')?.[1]) || CAPE_MS
  // Capes face like Lunar's: no mirroring, so buildRig is used as it is.
  const m = finish(buildRig(geo, image, stackOf(image, geo, pace), [], { raw }))
  return withGlow(m, find(files, isGlow)?.[1])
}

/** Adds the bundle's glow picture, if any, as a full-bright pass that follows the texture's frames. */
async function withGlow(m: LoadedModel, png: Uint8Array | undefined): Promise<LoadedModel> {
  if (!png) return m
  let base: { map?: Parameters<ReturnType<typeof addGlowLayer>['sync']>[0] | null } | undefined
  m.object.traverse((o) => (base ??= (o as Object3D & { material?: typeof base }).material))
  const glow = addGlowLayer(m.object, await bitmap(png))
  const sync = () => base?.map && glow.sync(base.map)
  sync()
  return {
    ...m,
    get state() {
      return m.state
    },
    tick(ms) {
      m.tick(ms)
      sync()
    },
    dispose() {
      m.dispose()
      glow.dispose()
    },
  }
}

/** Pets stand on the floor at the origin: beside the player, on their left, when worn. */
const PET_AT: [number, number, number] = [20, 0, 0]

function placeFor(slot: string, type: string) {
  return (root: Object3D) => {
    if (slot === 'boots') return anchorLegs(root)
    if (type === 'pet') return void anchorAll(root, 'body', PET_AT, 1, true)
    // Shoulder pieces are modelled around the arm they belong to.
    if (slot === 'shoulder') {
      root.updateMatrixWorld(true)
      const side = sideOf(root)
      return void anchorAll(root, side ?? 'body')
    }
    anchorAll(root, SLOT_PART[slot] ?? 'body')
  }
}
function sideOf(root: Object3D): Part | undefined {
  let min = Infinity
  let max = -Infinity
  root.traverse((o) => {
    if (!(o as { isMesh?: boolean }).isMesh) return
    const x = o.matrixWorld.elements[12]!
    min = Math.min(min, x)
    max = Math.max(max, x)
  })
  return min > 0 ? 'leftarm' : max < 0 ? 'rightarm' : undefined
}

async function loadVariant(e: PolyEntry, v: PolyVariant, o: { raw: boolean; slim: boolean }): Promise<LoadedModel> {
  const file = o.slim ? (v.slim ?? v.wide) : v.wide
  const files = await loadBundle(file)
  if (e.type === 'cape') return capeModel(files, o.raw)
  const geoFile = find(files, (n) => n.endsWith('.geo.json') && n !== 'player.geo.json')
  const png = find(files, (n) => n.endsWith('.png') && !isGlow(n))
  if (!geoFile || !png) throw new Error(`${e.item.name} has no model this viewer can read`)
  const geo = json<GeoFile>(geoFile[1])
  const anim = find(files, isAnim)
  const image = await bitmap(png[1])
  // Some wings are laid out on a texture smaller than their geometry says; the picture's own size counts then.
  const d = geo['minecraft:geometry']?.[0]?.description
  if (d && image.width < (d.texture_width ?? 0)) {
    d.texture_height = (image.width * (d.texture_height ?? image.width)) / d.texture_width!
    d.texture_width = image.width
  }
  const m = bedrockModel({
    geo,
    bitmap: image,
    layout: stackOf(image, geo, SHEET_MS),
    anim: anim && normalizeAnims(json<AnimFile>(anim[1])),
    paint: glowOf,
    place: o.raw ? placeFor(file.slot, e.type) : undefined,
    raw: o.raw,
  })
  return withGlow(m, find(files, isGlow)?.[1])
}

/** PolyPlus poses each vanilla part on its own; a head's or an arm's props hang from the bone of its name. */
const EMOTE_PARTS: Record<PlayerPart, string> = { head: 'head', body: 'body', arm_right: 'rightArm', arm_left: 'leftArm', leg_right: 'rightLeg', leg_left: 'leftLeg' }

async function emoteModel(e: PolyEntry, wear?: (slim: boolean) => Promise<LoadedModel[]>): Promise<LoadedModel> {
  const files = await loadBundle(e.variants[0]!.wide)
  const found = find(files, isAnim)
  if (!found) throw new Error(`${e.item.name} has no animation this viewer can read`)
  const anim = json<AnimFile>(found[1])
  const geoFile = find(files, (n) => n.endsWith('.geo.json'))
  const png = find(files, (n) => n.endsWith('.png') && !isGlow(n))
  const geo = geoFile && json<GeoFile>(geoFile[1])
  const texture = geo && png && (await bitmap(png[1]))
  return buildPlayerEmote(
    {
      anim,
      sequence: Object.keys(anim.animations ?? {}).slice(0, 1),
      names: EMOTE_PARTS,
      props: geo && texture && { geo, texture, layout: stackOf(texture, geo, SHEET_MS), y: 0, follow: true, paint: glowOf },
      files: wear ? [] : await sources(e),
    },
    wear,
  )
}

/** The item with its variants: choosing one swaps the whole model, as variants can differ in shape. */
async function model(e: PolyEntry, o: { raw: boolean; slim: boolean }): Promise<LoadedModel> {
  let current = await loadVariant(e, e.variants[0]!, o)
  // The files are only offered for download from the item's own window.
  const files = o.raw ? [] : await sources(e)
  const object = new Group()
  object.add(current.object)
  let asked = 0
  let gone = false
  const out: LoadedModel = {
    object,
    files,
    frames: current.frames,
    still: current.still,
    get states() {
      return current.states
    },
    get state() {
      return current.state
    },
    setState: (s) => current.setState(s),
    tick: (ms) => current.tick(ms),
    dispose() {
      gone = true
      current.dispose()
    },
  }
  if (e.variants.length > 1) {
    out.variants = e.variants.map((v) => v.name)
    out.variant = out.variants[0]
    out.setVariant = async (name) => {
      const v = e.variants.find((x) => x.name === name)
      if (!v || name === out.variant) return
      const mine = ++asked
      out.variant = name
      const next = await loadVariant(e, v, o)
      // Another variant was chosen, or the window closed, while this one loaded.
      if (gone || mine !== asked) return next.dispose()
      object.remove(current.object)
      current.dispose()
      current = next
      object.add(next.object)
    }
  }
  return out
}

/** Every variant's files, in a folder each when there are several. */
async function sources(e: PolyEntry): Promise<DownloadFile[]> {
  const all = e.variants.flatMap((v) => [{ dir: v.name, file: v.wide }, ...(v.slim && v.slim !== v.wide ? [{ dir: `${v.name} (slim)`, file: v.slim }] : [])])
  const bundles = await Promise.all(all.map((b) => loadBundle(b.file)))
  return bundles.flatMap((b, i) => [...b].map(([name, data]) => ({ name: all.length > 1 ? `${all[i]!.dir.replace(/[\\/:*?"<>|]/g, '_')}/${name}` : name, data })))
}

export const polyplusProvider = simpleProvider<PolyEntry>({
  id: 'polyplus',
  name: 'PolyPlus',
  about: { host: 'plus.polyfrost.org', owner: 'Polyfrost', credits: ['Models are Bedrock geometry; covers and textures come from the PolyPlus catalog.'] },
  categories: POLY_CATEGORIES,
  fields: [
    ['variants', 'Variants', 'number'],
    ['variantNames', 'Variant names', 'text'],
  ],
  async load() {
    return buildPolyCatalog(JSON.parse(text.decode(await getFreshBuffer(INDEX_URL))))
  },
  image: (e) => covers.get(e.variants[0]!.cover!),
  model: (e, o) => (e.type === 'emote' ? emoteModel(e) : model(e, o)),
  sources,
  estimate: (e) => e.variants.length * 4_000,
  info: (e) => ({ Variants: e.variants.length > 1 ? String(e.variants.length) : undefined, Slot: e.variants[0]!.wide.slot.replace(/_/g, ' ') }),
  emoteCategory: 'emote',
  async dress(worn, emote) {
    if (emote?.type === 'emote') return emoteModel(emote, (slim) => loadWorn(worn, (e) => model(e, { raw: true, slim })))
    const hashOf = await lunarHashOf()
    return dressPlayer(worn.map((e) => ({ kind: 'bedrock', item: e.item, e })), undefined, undefined, hashOf, (w, slim) => model(w.e, { raw: true, slim }))
  },
})
