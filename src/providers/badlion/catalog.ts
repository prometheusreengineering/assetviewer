// Badlion's catalog from the viewer's own files: `cosmetics.json` and `models.json` in the asset jars, the list
// of files next to them, and the dumps of the Prometheus patch (which win, being what the client really uses).
import type { FieldValue } from '../types'
import type { SimpleCatalog, SimpleEntry } from '../simple'

export const ROOT = 'assets/minecraft/blc/textures/cosmetics/'
export const COSMETICS_JSON = 'blc/cosmetics/cosmetics.json'
export const MODELS_JSON = 'blc/cosmetics/models.json'

export interface Vec {
  x: number
  y: number
  z: number
}
export interface ModelDef {
  modelName?: string
  scale?: number
  flipUVs?: boolean
  applyChroma?: boolean
  md5format?: boolean
  subModelTexture?: boolean
  subModels?: ModelDef[] | null
  sizingData?: Sizing
  /** `inverted`: a shield whose design is on its -z side. */
  shieldModelData?: { inverted?: boolean }
  translation?: Vec
  /** Degrees in `x` about the axis (`y`, `z`, `w`). */
  rotation?: Vec & { w: number }
  extraModels?: Record<string, ModelDef> | null
}
export interface Sizing {
  scale?: number
  offsetX?: number
  offsetY?: number
  offsetZ?: number
}
export interface RawCosmetic {
  cosmeticId: number
  name?: string
  modelName?: string
  animationData?: { frames?: number }
  petData?: { onHead?: boolean }
  sizingData?: Sizing
  allowChroma?: boolean
  transparent?: boolean
  /** `beam`: a light blade, see-through in its texture; with a `beamColor` the client draws the light itself. */
  itemData?: { beam?: boolean; beamColor?: { alpha?: number } }
}
export type RawRegistry = Record<string, RawCosmetic[]>
export type RawModels = Record<string, Record<string, ModelDef>>

export interface BadlionPart {
  path: string
  texture: string
  def: ModelDef
}
export interface BadlionEntry extends SimpleEntry {
  type: string
  raw: RawCosmetic
  /** Its model's settings, if the client lists any. */
  def?: ModelDef
  kind: 'model' | 'cape' | 'dragon' | 'image' | 'data'
  /** Texture variants (a sword's materials, a cape and its elytra); the first is the default. */
  textures: { name: string; path: string }[]
  /** Drawn over the whole model (multi-layer cosmetics). */
  overlay?: string
  parts: BadlionPart[]
  /** `.md5anim` files by state. */
  anims: { name: string; path: string }[]
  /** Flat picture for the card. */
  gui?: string
}

/** type -> [label, icon, group]; also the sidebar order. */
const TYPES: Record<string, [string, string, string]> = {
  HAT: ['Hats', 'pi-crown', 'Cosmetics (3D)'],
  EARS: ['Ears', 'pi-headphones', 'Cosmetics (3D)'],
  EYES: ['Glasses', 'pi-eye', 'Cosmetics (3D)'],
  NOSE: ['Noses', 'pi-circle', 'Cosmetics (3D)'],
  MOUTH: ['Mouths', 'pi-face-smile', 'Cosmetics (3D)'],
  MASK: ['Masks', 'pi-shield', 'Cosmetics (3D)'],
  BANDANA: ['Bandanas', 'pi-flag', 'Cosmetics (3D)'],
  NECK: ['Necklaces', 'pi-heart', 'Cosmetics (3D)'],
  CAPE: ['Cloaks', 'pi-bookmark', 'Cosmetics (3D)'],
  WINGS: ['Wings', 'pi-send', 'Cosmetics (3D)'],
  BACK: ['Back', 'pi-briefcase', 'Cosmetics (3D)'],
  TAIL: ['Tails', 'pi-share-alt', 'Cosmetics (3D)'],
  BELT: ['Belts', 'pi-minus', 'Cosmetics (3D)'],
  ARM_BAND: ['Arm bands', 'pi-circle', 'Cosmetics (3D)'],
  BOOTS: ['Boots', 'pi-arrow-down', 'Cosmetics (3D)'],
  SHIELD: ['Shields', 'pi-shield', 'Cosmetics (3D)'],
  SWORD: ['Swords', 'pi-bolt', 'Cosmetics (3D)'],
  BOW: ['Bows', 'pi-directions', 'Cosmetics (3D)'],
  PET: ['Pets', 'pi-heart', 'Cosmetics (3D)'],
  SPRAY: ['Sprays', 'pi-image', 'Images'],
  INSIDER_NAMETAG_ICON: ['Nametag icons', 'pi-tag', 'Images'],
  BLC_NAMETAG_ICON: ['Client icons', 'pi-tag', 'Images'],
  INSIDER_NAMETAG_BORDER: ['Nametag borders', 'pi-tag', 'Images'],
  AURA: ['Auras', 'pi-sun', 'Other'],
  PLAYER_PET: ['Player pets', 'pi-user', 'Other'],
  PROJECTILE: ['Projectiles', 'pi-forward', 'Other'],
}
const words = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
export const typeId = (t: string) => t.toLowerCase()
export const BADLION_CATEGORIES = [...Object.entries(TYPES).map(([t, [label, icon, group]]): [string, string, string, string] => [typeId(t), label, icon, group]), ['unknown', 'Unknown', 'pi-question-circle', 'Other'] as [string, string, string, string]]

const FOLDER: Record<string, string> = { CAPE: 'cloak', WINGS: 'wing', ARM_BAND: 'armband', INSIDER_NAMETAG_ICON: 'insider_nametag' }
/** Diamond first: the one the client's own pictures show. */
const MATERIALS = ['diamond', 'netherite', 'gold', 'iron', 'stone', 'wood']

/** Dumps override the registry's entries of the same type and id, and add the ones it lacks. */
export function mergeDumps(registry: RawRegistry, dumps: { type: string; cosmetic: RawCosmetic }[]): RawRegistry {
  const out: Record<string, Map<number, RawCosmetic>> = {}
  const put = (type: string, c: RawCosmetic) => typeof c?.cosmeticId === 'number' && (out[type] ??= new Map()).set(c.cosmeticId, c)
  for (const [type, list] of Object.entries(registry)) for (const c of list ?? []) put(type, c)
  for (const d of dumps) put(d.type, d.cosmetic)
  return Object.fromEntries(Object.entries(out).map(([t, m]) => [t, [...m.values()]]))
}

/** `files`: every path below ROOT, without ROOT. */
export function buildBadlionCatalog(registry: RawRegistry, models: RawModels, files: Set<string>): SimpleCatalog<BadlionEntry> {
  const animsOf = new Map<string, { name: string; path: string }[]>()
  for (const f of files) {
    if (!f.endsWith('.md5anim')) continue
    const cut = f.lastIndexOf('/')
    const list = animsOf.get(f.slice(0, cut)) ?? []
    list.push({ name: f.slice(cut + 1, -8), path: f })
    animsOf.set(f.slice(0, cut), list)
  }
  const first = (...paths: string[]) => paths.find((p) => files.has(p))
  const entries: BadlionEntry[] = []
  for (const [type, list] of Object.entries(registry)) {
    const dir = FOLDER[type] ?? typeId(type)
    const mesh = (name: string, folder: string, md5?: boolean) => {
      const at = [`${dir}/models/${folder}/${name}`, `${dir}/models/${name}`]
      return first(...(md5 ? ['md5mesh', 'obj'] : ['obj', 'md5mesh']).flatMap((ext) => at.map((p) => `${p}.${ext}`)))
    }
    for (const c of list) {
      const id = c.cosmeticId
      const plain = [`${dir}/${id}/${dir}_${id}`, `${dir}/${dir}_${id}`, `${dir}/${id}/${dir}`, `${dir}/${id}`]
      const main = first(...plain.map((p) => `${p}.avif`), ...plain.map((p) => `${p}-1.avif`))
      const base = main?.slice(0, -5)
      const textures = main ? [{ name: 'Default', path: main }] : MATERIALS.filter((m) => files.has(`${dir}/${id}/${m}.avif`)).map((m) => ({ name: words(m), path: `${dir}/${id}/${m}.avif` }))
      const entry: BadlionEntry = {
        item: { id: `${typeId(type)}-${id}`, name: c.name?.trim() || `${words(type)} ${id}`, category: TYPES[type] ? typeId(type) : 'unknown', render: 'file', fields: {} },
        wearable: false,
        type,
        raw: c,
        kind: 'data',
        textures,
        parts: [],
        anims: [],
        gui: first(`${dir}/${id}/gui/${dir}_${id}.avif`, `${dir}/${dir}_${id}_gui.avif`, `${dir}/${id}/${dir}-gui.avif`, `${dir}/${id}/gui/diamond.avif`),
      }
      const def = c.modelName ? (models[type]?.[c.modelName] ?? { modelName: c.modelName }) : undefined
      if (c.modelName && models[type]?.[c.modelName]) entry.def = def
      const path = def && mesh(c.modelName!, c.modelName!, def.md5format)
      if (path && textures.length) {
        entry.kind = 'model'
        entry.parts.push({ path, texture: textures[0]!.path, def })
        // The bow's string is a model of its own, one per draw stage; at rest it is the first.
        const more = [...(def.subModels ?? []), ...Object.entries(def.extraModels ?? {}).filter(([n]) => n === 'string').flatMap(([, d]) => [{ ...d, modelName: 'string_0' }])]
        for (const sub of more) {
          const p = sub.modelName && mesh(sub.modelName, c.modelName!, sub.md5format)
          if (!p || p === path) continue
          const own = base && first(`${base}_${sub.modelName}.avif`, ...(sub.applyChroma ? [`${base}_2.avif`, `${base}-1.avif`] : []))
          entry.parts.push({ path: p, texture: own || textures[0]!.path, def: { ...sub, translation: sub.translation ?? def.translation, rotation: sub.rotation ?? def.rotation } })
        }
        entry.anims = path.endsWith('.md5mesh') ? (animsOf.get(path.slice(0, path.lastIndexOf('/'))) ?? []) : []
        if (base && !base.endsWith('-1') && !entry.parts.some((p) => p.texture === `${base}-1.avif`)) entry.overlay = first(`${base}-1.avif`)
      } else if (type === 'CAPE' && main) {
        entry.kind = 'cape'
        entry.textures[0]!.name = 'Cloak'
        const elytra = first(`elytra/${id}/elytra_${id}.avif`, `elytra/elytra_${id}.avif`)
        if (elytra) entry.textures.push({ name: 'Elytra', path: elytra })
        if (!base!.endsWith('-1')) entry.overlay = first(`${base}-1.avif`)
      } else if (type === 'WINGS' && main && !c.modelName && !c.animationData) entry.kind = 'dragon'
      else if (textures.length && type !== 'AURA') entry.kind = 'image'

      const { item } = entry
      item.render = entry.kind === 'model' || entry.kind === 'cape' || entry.kind === 'dragon' ? '3d' : entry.kind === 'image' ? 'image' : 'file'
      entry.wearable = item.render === '3d'
      const fields: Record<string, FieldValue> = { id, animatedTexture: (c.animationData?.frames ?? 1) > 1, chroma: !!c.allowChroma }
      if (c.modelName) fields.model = c.modelName
      if (type === 'CAPE') fields.elytra = entry.textures.length > 1
      item.fields = fields
      entries.push(entry)
    }
  }
  entries.sort((a, b) => a.item.name.localeCompare(b.item.name))
  return { entries, files: files.size }
}
