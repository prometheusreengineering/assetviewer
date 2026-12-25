import { getFreshBuffer } from '../../cdn'
import type { AnimFile } from '../../three/animation/bedrockAnim'
import type { Part } from '../../three/bedrock'
import type { Paint } from '../../three/paint'
import type { FieldValue } from '../types'
import type { SimpleCatalog, SimpleEntry } from '../simple'

// LabyMod's old addresses redirect to these; asking them directly saves a hop.
const API = 'https://laby.net/api/v3/items/'
export const COSMETICS_INDEX = `${API}legacy/cosmetics/index.json`
export const EMOTES_INDEX = `${API}legacy/emotes/index.json`
const ASSETS = `${API}legacy-assets/`

export interface LabyCosmetic {
  id: number
  type: 'COSMETIC' | 'FLYING_PET' | 'SHOULDER_PET' | 'WALKING_PET'
  name: string
  scale?: number
  attached_to?: 'BODY' | 'HEAD' | 'LEG' | 'ARM'
  texture_type?: string
  texture_directory?: string
  draft?: boolean
  category?: string | null
  position?: string | null
  /** What `default_data` holds, in order: `12_texture`, `rgb`, `side`, `offset[y=-1<3]`, ... */
  option_list?: string[]
  default_data?: string[] | null
  mirror?: boolean
  mirror_type?: 'MIRROR' | 'DUPLICATE' | 'ROTATE'
  frame_aspect_ratio?: { width: number; height: number }
  frame_animation_delay?: number
  /** Particle effect files. */
  particles?: string[]
}
export interface LabyEmote {
  id: number
  name: string
  draft?: boolean
  props?: boolean
  textureRatio?: { width: string | number; height: string | number }
  textureAnimationDelay?: number
  /** Animated on a player model of its own, whose parts may hang from each other. */
  playerModel?: boolean
}

/** A cosmetic's options as the client would fill them in for someone who changed nothing. */
export interface LabyOptions {
  texture?: { dir: string; uuid: string }
  colors: string[]
  right: boolean
  /** Extra position (px, y up). */
  offset: [number, number, number]
  /** Drawn with a player's own skin (Minime). */
  skin: boolean
}

export interface LabyEntry extends SimpleEntry {
  cosmetic?: LabyCosmetic
  emote?: LabyEmote
  options: LabyOptions
}

const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function defaultOptions(c: LabyCosmetic): LabyOptions {
  const out: LabyOptions = { colors: [], right: false, offset: [0, 0, 0], skin: false }
  const data = c.default_data ?? []
  ;(c.option_list ?? []).forEach((opt, i) => {
    const v = String(data[i] ?? '')
    const tex = /^(?:(\d+)_)?texture$/.exec(opt)
    if (tex) {
      if (UUID.test(v)) out.texture ??= { dir: tex[1] ?? c.texture_directory ?? String(c.id), uuid: v }
    } else if (opt === 'rgb') out.colors.push(/^[0-9a-f]{6}$/i.test(v) ? v : 'ffffff')
    else if (opt === 'side' || opt === 'shoulder_side') out.right = v === '1'
    else if (opt === 'mojang_uuid') out.skin = true
    else if (opt.startsWith('offset')) {
      const n = v.split(';').map(Number)
      if (n.length === 3 && n.every(Number.isFinite)) out.offset = n as [number, number, number]
    }
  })
  return out
}

/** The bone-name effects that decide what shows (LabyMod's LayerGeometryEffect). */
export function boneHidden(name: string, o: { texture?: string; slim: boolean; right: boolean }): boolean {
  const [effect, arg, extra] = name.split('_')
  if (effect !== 'layer' || !arg) return false
  const negate = extra === 'negate'
  if (arg === 'slim') return o.slim === negate
  if (arg === 'right') return o.right === negate
  if (!/^[0-9a-f]{32}$/i.test(arg) || !o.texture) return false
  return (o.texture.replace(/-/g, '').toLowerCase() === arg.toLowerCase()) === negate
}

/** `color_1_b`: the second default colour; `color_rainbow_4000_a`: a colour cycle; `glow_a`: full-bright. */
export function bonePaint(name: string, colors: string[]): Paint | undefined {
  const [effect, arg, extra] = name.split('_')
  if (effect === 'glow') return { glow: 1 }
  if (effect !== 'color' || !arg) return undefined
  if (arg.toLowerCase() === 'rainbow') return Number(extra) > 0 ? { rainbowMs: Number(extra) } : undefined
  const color = /^\d+$/.test(arg) ? colors[Number(arg)] : undefined
  return color ? { color } : undefined
}

/** What an animation is played on: LabyMod keeps command-line style flags in `anim_time_update`. */
export function triggersOf(flags: unknown): { on: string[]; chance: number; sneaking?: boolean } {
  const s = typeof flags === 'string' ? flags : ''
  const flag = (f: string) => new RegExp(`(?:^|\\s)-${f}\\s+(\\S+)`).exec(s)?.[1]
  const when = flag('c')?.toUpperCase()
  return {
    on: (flag('t') ?? '').toUpperCase().split(',').filter(Boolean),
    chance: Number(flag('p') ?? 100),
    sneaking: when === 'SNEAKING' ? true : when === 'NOT_SNEAKING' ? false : undefined,
  }
}

const REST = 'rest'
/**
 * The client starts animations by trigger; the viewer has a menu. The one a standing player gets most often
 * becomes `idle`, a walking player's `moving`, others keep their names. Nothing to play while standing: `rest`.
 */
export function labyStates(file: AnimFile): { file: AnimFile; preferred: string[] } {
  const all = Object.entries(file.animations ?? {}).map(([name, a]) => ({ name, a, ...triggersOf((a as { anim_time_update?: unknown }).anim_time_update) }))
  const pick = (test: (on: string[]) => boolean) =>
    all.filter((x) => x.sneaking !== true && test(x.on)).sort((a, b) => b.chance - a.chance)[0]
  // Without any flags the client can't start it either, but it's the only thing to show.
  const idle = pick((on) => on.includes('IDLE')) ?? (all.length && all.every((x) => !x.on.length) ? all[0] : undefined)
  const moving = pick((on) => on.includes('MOVING'))
  const animations: AnimFile['animations'] = {}
  if (idle) animations.idle = idle.a
  else if (all.length) animations[REST] = { bones: {} }
  if (moving && moving !== idle) animations.moving = moving.a
  for (const x of all) {
    if (x === idle || x === moving) continue
    let name = x.name.replace(/^animation\./, '')
    while (name in animations) name += '_'
    animations[name] = x.a
  }
  return { file: { ...file, animations }, preferred: ['idle', REST] }
}

/** What an emote plays for a standing player: the animation without a trigger, then the one for standing still. */
export function labyEmoteSequence(file: AnimFile): string[] {
  const all = Object.entries(file.animations ?? {}).map(([name, a]) => ({ name, a, ...triggersOf((a as { anim_time_update?: unknown }).anim_time_update) }))
  const start = all.find((x) => !x.on.length)
  const idle = all.find((x) => x.on.includes('IDLE') && x.sneaking !== true)
  if (start && (start.a.loop === true || start.a.loop === 'true')) return [start.name]
  const seq = [start, idle].filter((x) => !!x).map((x) => x.name)
  return seq.length ? seq : all.slice(0, 1).map((x) => x.name)
}

/** Where a cosmetic's origin sits on the player (file px, y up): the pivot of the part it is attached to. */
export function attachPoint(c: LabyCosmetic, right: boolean, slim: boolean): { part: Part; at: [number, number, number] } {
  const x = right ? -1 : 1
  // Pets are drawn on their own: on a shoulder, hovering behind it, or on the floor next to the player.
  if (c.type === 'SHOULDER_PET') return { part: 'body', at: [6 * x, 24, 0] }
  if (c.type === 'FLYING_PET') return { part: 'body', at: [(c.attached_to === 'ARM' ? 6 : 12) * x, 24, 0] }
  if (c.type === 'WALKING_PET') return { part: 'body', at: [22, 0, 0] }
  if (c.attached_to === 'HEAD') return { part: 'head', at: [0, 24, 0] }
  if (c.attached_to === 'ARM') return { part: right ? 'rightarm' : 'leftarm', at: [(slim ? 5.5 : 6) * x, 24, 0] }
  if (c.attached_to === 'LEG') return { part: right ? 'rightleg' : 'leftleg', at: [2 * x, 12, 0] }
  return { part: 'body', at: [0, 24, 0] }
}

export const LABY_CATEGORIES: [string, string, string, string][] = [
  ['hats', 'Hats', 'pi-crown', 'Cosmetics (3D)'],
  ['headgear', 'Headgear', 'pi-circle', 'Cosmetics (3D)'],
  ['face', 'Face', 'pi-face-smile', 'Cosmetics (3D)'],
  ['cloaks', 'Cloaks', 'pi-bookmark', 'Cosmetics (3D)'],
  ['wings', 'Wings', 'pi-send', 'Cosmetics (3D)'],
  ['back', 'Back', 'pi-briefcase', 'Cosmetics (3D)'],
  ['body', 'Body', 'pi-user', 'Cosmetics (3D)'],
  ['lanyards', 'Lanyards', 'pi-id-card', 'Cosmetics (3D)'],
  ['arms', 'Arms', 'pi-hammer', 'Cosmetics (3D)'],
  ['shoes', 'Shoes', 'pi-arrow-down', 'Cosmetics (3D)'],
  ['auras', 'Auras', 'pi-sun', 'Cosmetics (3D)'],
  ['underglow', 'Underglow', 'pi-lightbulb', 'Cosmetics (3D)'],
  ['trails', 'Trails', 'pi-ellipsis-h', 'Cosmetics (3D)'],
  ['pets', 'Pets', 'pi-heart', 'Cosmetics (3D)'],
  ['other', 'Other', 'pi-question-circle', 'Cosmetics (3D)'],
  ['emotes', 'Emotes', 'pi-video', 'Emotes'],
]
/** The index spells its categories two ways (`CLOAK`, `cloaks`). */
const CATEGORY: Record<string, string> = { hat: 'hats', headwear: 'headgear', halo: 'headgear', cloak: 'cloaks', wing: 'wings', bodywear: 'body', lanyard: 'lanyards', arm: 'arms', shoe: 'shoes', aura: 'auras', trail: 'trails', pet: 'pets', 'walking-pets': 'pets' }
const IDS = new Set(LABY_CATEGORIES.map(([id]) => id))

export function categoryOf(c: LabyCosmetic): string {
  const raw = (c.category ?? '').toLowerCase()
  const id = CATEGORY[raw] ?? raw
  if (IDS.has(id) && id !== 'emotes') return id
  return c.type === 'COSMETIC' ? 'other' : 'pets'
}

const words = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

export const cosmeticUrl = (c: LabyCosmetic, file: string) => `${ASSETS}dl/cosmetics/${encodeURIComponent(c.texture_directory ?? String(c.id))}/${file}`
export const textureUrl = (t: { dir: string; uuid: string }) => `${ASSETS}dl/textures/${encodeURIComponent(t.dir)}/${t.uuid}`
export const emoteUrl = (e: LabyEmote, file: string) => `${ASSETS}neo/emotes/${e.id}/${file}`

// (a few drafts have no name: they go by their number)
const listOf = <T>(v: Record<string, T> | T[] | undefined): T[] => (Array.isArray(v) ? v : Object.values(v ?? {}))

export function buildLabyCatalog(
  cosmetics: { cosmetics?: Record<string, LabyCosmetic> | LabyCosmetic[] },
  emotes: { emotes?: Record<string, LabyEmote> | LabyEmote[] },
): SimpleCatalog<LabyEntry> {
  const entries: LabyEntry[] = []
  for (const c of listOf(cosmetics.cosmetics)) {
    const options = defaultOptions(c)
    const fields: Record<string, FieldValue> = { id: c.id, kind: words(c.type), draft: !!c.draft, animatedTexture: !!c.frame_aspect_ratio, recolorable: options.colors.length > 0 }
    if (c.attached_to) fields.attachedTo = words(c.attached_to)
    if (c.position) fields.position = words(c.position)
    entries.push({ cosmetic: c, options, wearable: true, item: { id: `c${c.id}`, name: c.name?.trim() || `Cosmetic ${c.id}`, category: categoryOf(c), render: '3d', fields } })
  }
  for (const e of listOf(emotes.emotes)) {
    entries.push({
      emote: e,
      options: defaultOptions({ id: e.id, type: 'COSMETIC', name: e.name }),
      wearable: false,
      item: { id: `e${e.id}`, name: e.name?.trim() || `Emote ${e.id}`, category: 'emotes', render: '3d', thumb: 'none', fields: { id: e.id, kind: 'Emote', draft: !!e.draft, props: !!e.props } },
    })
  }
  entries.sort((a, b) => a.item.name.localeCompare(b.item.name))
  return { entries, files: entries.length * 3 }
}

export async function loadLabyCatalog(): Promise<SimpleCatalog<LabyEntry>> {
  const [cosmetics, emotes] = await Promise.all([COSMETICS_INDEX, EMOTES_INDEX].map(async (url) => JSON.parse(new TextDecoder().decode(await getFreshBuffer(url)))))
  return buildLabyCatalog(cosmetics, emotes)
}
