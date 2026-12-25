// What the page needs to know about a provider before its code is loaded.
export interface ProviderMeta {
  id: string
  name: string
  /** One line for the provider switcher. */
  desc: string
  /** Where the assets are served from and who owns them (home page). */
  about: { host: string; owner: string }
  /** Read from the viewer's own files, which they may have to connect first. */
  local?: boolean
}

/** The provider that has all the others in it. */
export const ALL = 'all'

const list: ProviderMeta[] = [
  {
    id: ALL,
    name: 'All providers',
    desc: 'Cosmetics and emotes from every provider',
    about: { host: "each provider's own servers and your own files", owner: 'any of these clients and mods or their makers' },
  },
  {
    id: 'lunar',
    name: 'Lunar Client',
    desc: 'Cosmetics and emotes from the Lunar Client catalog',
    about: { host: 'textures.lunarclientcdn.com', owner: 'Lunar Client or Moonsworth' },
  },
  {
    id: 'dawn',
    name: 'Dawn Client',
    desc: 'Cosmetics and emotes from the Dawn Client catalog',
    about: { host: 'assets.dawn.gg', owner: 'Dawn Client' },
  },
  {
    id: 'essential',
    name: 'Essential',
    desc: 'Cosmetics and emotes from your own files',
    about: { host: 'your own Essential files (nothing is hosted here)', owner: 'Essential or ModCore' },
    local: true,
  },
  {
    id: 'polyplus',
    name: 'PolyPlus',
    desc: 'Cosmetics and emotes from the PolyPlus catalog',
    about: { host: 'plus.polyfrost.org', owner: 'Polyfrost' },
  },
  {
    id: 'laby',
    name: 'Laby Client',
    desc: 'Cosmetics and emotes from the Laby Client catalog',
    about: { host: 'laby.net', owner: 'LabyMedia' },
  },
  {
    id: 'badlion',
    name: 'Badlion Client',
    desc: 'Cosmetics from your own files',
    about: { host: 'your own game files', owner: 'Badlion' },
    local: true,
  },
]

export const PROVIDERS = Object.fromEntries(list.map((p) => [p.id, p])) as Record<string, ProviderMeta>

/** The first part of every address but the home page's. */
export const PROVIDER_IDS = list.map((p) => p.id)

/** The fields a provider shares with its description. */
export const describe = (id: string) => {
  const { name, about } = PROVIDERS[id]!
  return { id, name, about }
}
