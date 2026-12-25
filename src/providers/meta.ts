// What the page needs to know about a provider before its code is loaded.
export interface ProviderMeta {
  id: string
  name: string
  /** One line for the provider switcher. */
  desc: string
  /** Where the assets are served from and who owns them (footer and home page). */
  about: { host: string; owner: string; credits?: string[] }
  /** Read from the viewer's own files, which they may have to connect first. */
  local?: boolean
}

const list: ProviderMeta[] = [
  {
    id: 'all',
    name: 'All providers',
    desc: 'Every provider in one place',
    about: { host: "each provider's own servers and your own files", owner: 'any of these clients and mods or their makers' },
  },
  {
    id: 'lunar',
    name: 'Lunar Client',
    desc: 'Cosmetics, emotes and resources from the Lunar Client CDN',
    about: { host: 'textures.lunarclientcdn.com', owner: 'Lunar Client or Moonsworth', credits: ["Emotes are stored in McHorse's Blockbuster model format."] },
  },
  {
    id: 'dawn',
    name: 'Dawn Client',
    desc: 'Cosmetics from the Dawn Client asset CDN',
    about: { host: 'assets.dawn.gg', owner: 'Dawn Client', credits: ['Models are Bedrock geometry with GeckoLib animations; textures are animated WebP/AVIF.'] },
  },
  {
    id: 'essential',
    name: 'Essential Mod',
    desc: 'Cosmetics from your own files',
    about: { host: 'your own Essential Mod files (nothing is hosted here)', owner: 'Essential Mod or ModCore' },
    local: true,
  },
  {
    id: 'polyplus',
    name: 'PolyPlus',
    desc: 'Cosmetics and emotes from the PolyPlus catalog',
    about: { host: 'plus.polyfrost.org', owner: 'Polyfrost', credits: ['Models are Bedrock geometry; covers and textures come from the PolyPlus catalog.'] },
  },
  {
    id: 'laby',
    name: 'Laby Client',
    desc: 'Cosmetics and emotes from the LABY.net catalog',
    about: { host: 'laby.net', owner: 'LabyMedia', credits: ['Models are Bedrock geometry from the LabyMod shop, shown with their default colours and textures.'] },
  },
  {
    id: 'badlion',
    name: 'Badlion Client',
    desc: 'Cosmetics from your own files',
    about: { host: 'your own game files', owner: 'Badlion', credits: ['Models, textures and names are read from the Badlion Client files on your own disk.'] },
    local: true,
  },
]

export const PROVIDERS = Object.fromEntries(list.map((p) => [p.id, p])) as Record<string, ProviderMeta>

/** The fields a provider shares with its description. */
export const describe = (id: string) => {
  const { name, about } = PROVIDERS[id]!
  return { id, name, about }
}
