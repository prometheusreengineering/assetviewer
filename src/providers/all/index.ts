import { shallowRef } from 'vue'
import type { Morph } from '../lunar/emotes'
import { loadProvider } from '../index'
import { byName, mergeFields } from '../../filtering'
import { ALL, describe, PROVIDERS } from '../meta'
import type { CategoryDef, CosmeticItem, CosmeticProvider, FieldDef, ProviderSource } from '../types'

// Every provider's items in one catalog. Categories with the same name are one, and each item is still loaded by the
// provider it came from. Ids are `<provider>:<id>`, since two providers may use the same one.
export const EVERYTHING = 'everything'
export const OUTFIT = 'outfit'

interface Origin {
  provider: CosmeticProvider
  item: CosmeticItem
}
interface Merged {
  def: CategoryDef
  items: CosmeticItem[]
  /** The categories of the providers it is made of. */
  from: { provider: CosmeticProvider; category: string }[]
}

// The home page is there before they are.
const sources = shallowRef<ProviderSource[]>([])
let included: CosmeticProvider[] = []
let items: CosmeticItem[] = []
let categories = new Map<string, Merged>()
let byId = new Map<string, CosmeticItem>()
const origins = new WeakMap<CosmeticItem, Origin>()
// An item stays the same object when the catalogs are put together again, so what shows it isn't redrawn.
const wrapped = new WeakMap<CosmeticItem, CosmeticItem>()

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'other'
/** "Cosmetics (3D)", "Resources (2D)", ...: the providers name their sidebar sections a little differently. */
const groupOf = (g = '') => ['Cosmetics', 'Resources', 'Emotes'].find((k) => g.startsWith(k)) ?? g

function wrap(provider: CosmeticProvider, item: CosmeticItem): CosmeticItem {
  let w = wrapped.get(item)
  if (!w) {
    // `fields` stays shared through the prototype: image sizes are measured later and written to the original.
    const fields = Object.create(item.fields, { provider: { value: provider.name, enumerable: true } }) as CosmeticItem['fields']
    w = { ...item, id: `${provider.id}:${item.id}`, category: slug(String(item.fields.category ?? item.category)), fields }
    wrapped.set(item, w)
    origins.set(w, { provider, item })
  }
  return w
}
function origin(item: CosmeticItem): Origin {
  const o = origins.get(item) ?? origins.get(byId.get(item.id)!)
  if (!o) throw new Error(`Unknown item ${item.id}`)
  return o
}

function combine() {
  items = []
  categories = new Map()
  byId = new Map()
  const shown = new Set<string>()
  for (const provider of included) {
    const defs = new Set<string>()
    for (const def of provider.categories()) {
      if (def.id === EVERYTHING || def.id === OUTFIT) continue
      defs.add(def.id)
      const id = slug(def.label)
      let c = categories.get(id)
      if (!c) categories.set(id, (c = { def: { ...def, id, count: 0, group: groupOf(def.group) }, items: [], from: [] }))
      c.from.push({ provider, category: def.id })
    }
    for (const item of provider.items(EVERYTHING)) {
      const w = wrap(provider, item)
      items.push(w)
      byId.set(w.id, w)
      // Some files belong to no category of their provider's menu; they are only among everything.
      if (defs.has(item.category)) shown.add(w.id)
    }
  }
  // By name, not one provider after the other.
  items.sort(byName)
  for (const w of items) {
    const c = shown.has(w.id) ? categories.get(w.category) : undefined
    if (!c) continue
    c.def.count++
    c.items.push(w)
  }
}

/** What each provider makes of the items that are its own. */
function perProvider(list: CosmeticItem[]) {
  const out = new Map<CosmeticProvider, CosmeticItem[]>()
  for (const it of list) {
    const o = origin(it)
    const mine = out.get(o.provider)
    if (mine) mine.push(o.item)
    else out.set(o.provider, [o.item])
  }
  return out
}

export const allProvider: CosmeticProvider = {
  ...describe(ALL),
  available: true,
  emoteCategory: 'emotes',

  async load() {
    // One provider that can't be reached mustn't take the others with it. (Loading again is free, and files may have
    // been connected since.)
    const errors: unknown[] = []
    const found = await Promise.all(
      Object.values(PROVIDERS)
        .filter((p) => p.id !== ALL)
        .map(async ({ id, name }): Promise<{ source: ProviderSource; provider?: CosmeticProvider }> => {
          try {
            const provider = await loadProvider(id)
            await provider.load()
            if (provider.setup?.needed()) return { source: { id, name, count: 0, state: 'connect' } }
            return { source: { id, name, count: provider.items(EVERYTHING).length, state: 'ready' }, provider }
          } catch (e) {
            console.warn(name, e)
            errors.push(e)
            return { source: { id, name, count: 0, state: 'failed' } }
          }
        }),
    )
    sources.value = found.map((f) => f.source)
    included = found.flatMap((f) => f.provider ?? [])
    if (!included.length) throw errors[0] ?? new Error('No provider could be loaded')
    combine()
  },
  sources: () => sources.value,

  categories() {
    const list = [...categories.values()].map((c) => c.def)
    return [
      { id: EVERYTHING, count: items.length, label: 'All', icon: 'pi-th-large', group: '' },
      { id: OUTFIT, count: 0, label: 'Outfit builder', icon: 'pi-user-edit', group: 'Tools' },
      ...list,
    ]
  },
  items: (category) => (category === EVERYTHING ? items : (categories.get(category)?.items ?? [])),
  origin,
  itemById: (id) => byId.get(id),

  fields(category): FieldDef[] {
    const from = category === EVERYTHING ? included.map((provider) => ({ provider, category })) : (categories.get(category)?.from ?? [])
    const names = [...new Set(from.map((f) => f.provider.name))]
    const [name, ...rest] = mergeFields(from.map((f) => f.provider.fields(f.category)))
    return name ? [name, { key: 'provider', label: 'Provider', type: 'multi', options: names }, ...rest] : []
  },

  imageUrl: async (item) => {
    const o = origin(item)
    return o.provider.imageUrl(o.item)
  },
  imageFrames: async (item) => {
    const o = origin(item)
    return o.provider.imageFrames?.(o.item)
  },
  loadModel: async (item, opts) => {
    const o = origin(item)
    return o.provider.loadModel(o.item, opts)
  },
  sourceFiles: async (item) => {
    const o = origin(item)
    return (await o.provider.sourceFiles?.(o.item)) ?? []
  },
  estimateSize: (item) => {
    const o = origin(item)
    return o.provider.estimateSize?.(o.item) ?? 0
  },
  rawFile: async (item) => {
    const o = origin(item)
    return o.provider.rawFile!(o.item)
  },
  info: (item) => {
    const o = origin(item)
    return { Provider: o.provider.name, ...o.provider.info?.(o.item) }
  },
  source: async (item, opts) => {
    const o = origin(item)
    return (await o.provider.source?.(o.item, opts)) ?? []
  },
  repeats: (item) => {
    const o = origin(item)
    return o.provider.repeats?.(o.item) ?? {}
  },

  async ensureDimensions(list, onProgress, signal) {
    const progress = new Map<CosmeticProvider, [number, number]>()
    const report = () => {
      let done = 0
      let total = 0
      for (const [d, t] of progress.values()) [done, total] = [done + d, total + t]
      onProgress(done, total)
    }
    await Promise.all(
      [...perProvider(list)].map(([p, mine]) =>
        p.ensureDimensions?.(
          mine,
          (done, total) => {
            progress.set(p, [done, total])
            report()
          },
          signal,
        ),
      ),
    )
  },

  // Only Lunar Client's emotes move the player everything can be worn on; the others bring a skeleton of their own.
  poses: () => (categories.get('emotes')?.items ?? []).filter((it) => origin(it).provider.id === 'lunar'),

  async dressPlayer(list, emote) {
    const worn = list.map(origin)
    const pose = emote && origin(emote)
    // All from one provider: with its own rules, and its own emotes.
    const only = worn[0]?.provider ?? pose?.provider
    if (only?.dressPlayer && [...worn, ...(pose ? [pose] : [])].every((o) => o.provider === only)) return only.dressPlayer(worn.map((o) => o.item), pose?.item)
    const { dressMixed } = await import('../lunar')
    return dressMixed(
      worn.map(({ provider, item }) => {
        const as = provider.wornAs?.(item)
        return { kind: as?.kind ?? provider.id, morph: as?.morph as Morph | undefined, item, load: (slim: boolean) => provider.loadModel(item, { raw: true, slim }) }
      }),
      pose?.provider.id === 'lunar' ? pose.item : undefined,
    )
  },
  async exclusions(item) {
    const o = origin(item)
    const mine = (await o.provider.exclusions?.(o.item)) ?? []
    return [...categories.values()].filter((c) => c.from.some((f) => f.provider === o.provider && mine.includes(f.category))).map((c) => c.def.id)
  },

  stats: () => ({ items: items.length, files: included.reduce((n, p) => n + (p.stats?.().files ?? 0), 0), indexes: [] }),
}
