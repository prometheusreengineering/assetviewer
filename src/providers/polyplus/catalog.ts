import { getFreshBuffer } from '../../cdn'
import type { CosmeticItem } from '../types'
import type { SimpleCatalog, SimpleEntry } from '../simple'

/** The API sends no CORS headers: worker/polyplusProxy.ts in production, the Vite proxy in dev. */
export const INDEX_URL = '/polyplus/cosmetics'

interface ApiVariant {
  id: number
  name: string
  /** Arm width the variant is made for. */
  model?: 'slim' | 'wide'
  allowed_slots?: string[]
  url: string
  cover_url?: string
  /** sha256 of the file. */
  hash?: string
}
export interface ApiCosmetic {
  id: number
  type: string
  name: string
  variants: ApiVariant[]
}

export interface PolyFile {
  url: string
  slot: string
}
export interface PolyVariant {
  name: string
  cover?: string
  wide: PolyFile
  slim?: PolyFile
}
export interface PolyEntry extends SimpleEntry {
  type: string
  variants: PolyVariant[]
  /** The catalog's own entry. */
  raw: ApiCosmetic
}

/** API type -> sidebar entry. Unknown types get a category of their own name. */
export const POLY_CATEGORIES: [string, string, string, string][] = [
  ['hat', 'Hats', 'pi-crown', 'Cosmetics (3D)'],
  ['glasses', 'Glasses', 'pi-eye', 'Cosmetics (3D)'],
  ['cape', 'Capes', 'pi-bookmark', 'Cosmetics (3D)'],
  ['wings', 'Wings', 'pi-send', 'Cosmetics (3D)'],
  ['backpack', 'Backpacks', 'pi-briefcase', 'Cosmetics (3D)'],
  ['shoulder', 'Shoulders', 'pi-angle-double-up', 'Cosmetics (3D)'],
  ['glove', 'Gloves', 'pi-hammer', 'Cosmetics (3D)'],
  ['boots', 'Boots', 'pi-arrow-down', 'Cosmetics (3D)'],
  ['aura', 'Auras', 'pi-sun', 'Cosmetics (3D)'],
  ['pet', 'Pets', 'pi-heart', 'Cosmetics (3D)'],
  ['emote', 'Emotes', 'pi-video', 'Emotes'],
  ['other', 'Other', 'pi-file', 'Resources'],
]
const KNOWN = new Set(POLY_CATEGORIES.map(([id]) => id))

/** Files are asked for with their sha256, so they can be kept forever (see cdn.ts). */
const fileUrl = (v: ApiVariant) => (v.hash ? `${v.url}?h=${v.hash}` : v.url)

/** One item per group; variants of the same name that differ only in arm width are one variant. */
export function buildPolyCatalog(api: { cosmetics?: ApiCosmetic[] }): SimpleCatalog<PolyEntry> {
  const entries: PolyEntry[] = []
  let files = 0
  for (const c of api.cosmetics ?? []) {
    const variants: PolyVariant[] = []
    for (const v of c.variants ?? []) {
      if (!v.url) continue
      files++
      const slot = v.allowed_slots?.[0] ?? c.type
      const file = { url: fileUrl(v), slot }
      const same = v.model && variants.find((x) => x.name === v.name && (v.model === 'slim' ? !x.slim : x.wide === x.slim))
      if (same) {
        if (v.model === 'slim') same.slim = file
        else same.wide = file
      } else variants.push({ name: v.name, cover: v.cover_url, wide: file, slim: v.model === 'slim' ? file : undefined })
    }
    if (!variants.length) continue
    // Two variants can share a name; the Colour select needs them apart.
    const seen = new Map<string, number>()
    for (const v of variants) {
      const n = (seen.get(v.name) ?? 0) + 1
      seen.set(v.name, n)
      if (n > 1) v.name += ` (${n})`
    }
    const item: CosmeticItem = {
      id: String(c.id),
      name: c.name,
      category: KNOWN.has(c.type) ? c.type : 'other',
      render: '3d',
      // An emote's card shows its cover (a live one would need a player on each card).
      thumb: c.type === 'emote' && variants[0]!.cover ? 'image' : undefined,
      fields: { variants: variants.length, variantNames: variants.map((v) => v.name).join(', ') },
    }
    entries.push({ item, type: c.type, variants, raw: c, wearable: c.type !== 'emote' })
  }
  entries.sort((a, b) => a.item.name.localeCompare(b.item.name))
  return { entries, files }
}

export async function loadPolyCatalog(): Promise<SimpleCatalog<PolyEntry>> {
  return buildPolyCatalog(JSON.parse(new TextDecoder().decode(await getFreshBuffer(INDEX_URL))))
}
