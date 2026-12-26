// What a page is called and said to be about: in the browser's tab, by search engines and where a link is shown. The
// Worker (worker/pages.ts) sends the same words the app then sets.
export interface PageText {
  title: string
  description: string
}

export const SITE_NAME = 'Asset Viewer'
export const tabTitle = (title: string) => `${title} · ${SITE_NAME}`

// Labels that are a place on the body, not a thing.
const PLACES = /^(back|body|face|arms|shoulders|other)$/i
/** "Hats" -> "hats", "Back" -> "back cosmetics". */
export const things = (label: string) => (PLACES.test(label) ? `${label.toLowerCase()} cosmetics` : label.toLowerCase())
/** "Hats" -> "hat"; what comes in pairs stays as it is. */
export function thing(label: string): string {
  const l = things(label)
  return /(wings|shoes|boots|glasses|gloves|trails)$/.test(l) ? l : l.replace(/([^s])s$/, '$1')
}
const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** `client` is undefined for all of them together. */
export const clientText = (client: string | undefined, n: number): PageText => ({
  title: client ? `${client} cosmetics` : 'Minecraft client cosmetics',
  description: `${n ? `${count(n, 'cosmetic', 'cosmetics')} and emotes` : 'Cosmetics and emotes'}${client ? '' : ' of Lunar Client, Dawn Client, PolyPlus, Laby Client and more'} to view in 3D, try on and download.`,
})
export const localText = (client: string): PageText => ({
  title: `${client} cosmetics`,
  description: `View the ${client} cosmetics in your own game files in 3D. The files never leave your computer.`,
})
export const categoryText = (client: string | undefined, label: string, n: number): PageText => ({
  title: `${client ?? 'Minecraft'} ${things(label)}`,
  description: `${count(n, thing(label), things(label))} to view in 3D, try on and download.`,
})
/** A page of pictures or files. Some are called "Hats (2D)" or "All (Files)". */
export function flatText(client: string | undefined, label: string, n: number, kind: 'image' | 'file'): PageText {
  const [, name, extra] = /^(.*?)( \((?:2D|Files)\))?$/.exec(label)!
  const many = kind === 'image' ? 'pictures' : 'files'
  const what = name === 'All' ? many : !extra ? things(label) : kind === 'image' ? `2D ${things(name!)}` : `${thing(name!)} files`
  return { title: `${client ?? 'Minecraft'} ${what}`, description: `${count(n, many.slice(0, -1), many)} to view and download.` }
}
export const itemText = (client: string, label: string, name: string): PageText => ({
  title: `${name}, ${client} ${thing(label)}`,
  description:
    label === 'Emotes'
      ? `Watch the ${name} emote of ${client} in 3D on your own skin, and download the files.`
      : `View ${name} of ${client} in 3D, also on your own skin, and download the files.`,
})
const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : (words[0] ?? ''))
export const outfitText = (client: string | undefined, names: string[]): PageText =>
  names.length
    ? { title: `An outfit with ${list(names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names)}`, description: `${client ? `${client}: ` : ''}${list(names)}. See it in 3D on your own skin, or change what it has.` }
    : { title: client ? `${client} outfit builder` : 'Minecraft outfit builder', description: `Dress a player in ${client ? `${client} ` : ''}cosmetics in 3D, on your own skin.` }
export const searchText = (client: string | undefined, query: string): PageText => ({
  title: `“${query}” in ${client ?? 'every client'}`,
  description: `Cosmetics and emotes that match “${query}”, in 3D.`,
})
/** index.html says the same (a unit test compares them): the home page is served as it is. */
export const HOME_TITLE = 'Asset Viewer – Lunar Client, Laby Client, Essential & more cosmetics viewer'
export const HOME_DESCRIPTION =
  'Unofficial 3D viewer for Minecraft client cosmetics: browse every Lunar Client, Dawn Client, PolyPlus and Laby Client cosmetic, plus Essential and Badlion Client from your own game files. Preview in 3D, try them on your skin and download the files.'
