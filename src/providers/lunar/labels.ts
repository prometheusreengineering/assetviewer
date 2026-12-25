import { humanize, PREFIX, type LunarCatalog } from './catalog'

export const COSMETIC_LABELS: Record<string, [string, string]> = {
  hat: ['Hats', 'pi-crown'],
  mask: ['Masks', 'pi-face-smile'],
  bandanna: ['Bandannas', 'pi-flag'],
  glasses: ['Glasses', 'pi-eye'],
  dragon_wings: ['Wings', 'pi-send'],
  cloak: ['Cloaks', 'pi-bookmark'],
  pet: ['Pets', 'pi-heart'],
  companion: ['Companions', 'pi-users'],
  suits: ['Suits', 'pi-user'],
  backpack: ['Backpacks', 'pi-briefcase'],
  bodywear: ['Bodywear', 'pi-tag'],
  shoes: ['Shoes', 'pi-arrow-down'],
  neckwear: ['Neckwear', 'pi-link'],
  auras: ['Auras', 'pi-sun'],
  belts: ['Belts', 'pi-minus'],
  shields: ['Shields', 'pi-shield'],
  wristwear: ['Wristwear', 'pi-stopwatch'],
  sword: ['Swords', 'pi-bolt'],
  shovel: ['Shovels', 'pi-wrench'],
  hand: ['Hand items', 'pi-hammer'],
  items: ['Items', 'pi-box'],
  gadget: ['Gadgets', 'pi-cog'],
  emotes: ['Emotes', 'pi-video'],
}

export const RESOURCE_LABELS: Record<string, [string, string]> = {
  badges: ['Badges', 'pi-verified'],
  sprays: ['Sprays', 'pi-palette'],
  emote_icons: ['Emote icons', 'pi-image'],
  emote_textures: ['Emote textures', 'pi-images'],
  emote_data: ['Emote models & data', 'pi-database'],
  particle_textures: ['Particle textures', 'pi-sparkles'],
  particle_data: ['Particle schemes', 'pi-sliders-h'],
  icons: ['Icons', 'pi-th-large'],
  misc: ['Misc images', 'pi-image'],
  data: ['Data & shaders', 'pi-code'],
}

/** A category Lunar Client adds before the viewer knows it goes by its id, written like the others. */
export const categoryLabel = (id: string) => (COSMETIC_LABELS[id] ?? RESOURCE_LABELS[id])?.[0] ?? humanize(id)

/** Fills the catalog-wide fields (id, size, path, folder, ...) used by the filter and sort bar. */
export function enrich(c: LunarCatalog) {
  for (const e of c.entries) {
    const f = e.item.fields
    const cat = e.item.category
    f.category = categoryLabel(cat)
    if (e.kind === 'emote') {
      // Emotes span several shared files; path/size of the icon would mislead.
      f.type = '3D'
      continue
    }
    const ext = e.path.split('.').pop() ?? ''
    if (/^\d+$/.test(e.item.id)) f.id = Number(e.item.id)
    f.path = e.path
    f.folder = e.path.split('/').slice(0, -1).join('/')
    f.ext = ext
    f.size = c.sizes.get(PREFIX + e.path) ?? 0
    f.type = e.item.render === '3d' ? '3D' : e.item.render === 'image' ? '2D' : 'File'
    f.model = e.item.render === '3d'
  }
}
