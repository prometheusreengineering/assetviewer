// What the newer providers have in common: a flat list of entries behind the CosmeticProvider interface.
import { fetchImageSize } from '../dimensions'
import type { CategoryDef, CosmeticItem, CosmeticProvider, DownloadFile, FieldDef, FieldType, LoadedModel, SourceGroup } from './types'

export const EVERYTHING = 'everything'
export const OUTFIT = 'outfit'

export interface SimpleEntry {
  item: CosmeticItem
  /** Can be put on a player in the outfit builder. */
  wearable: boolean
}
export interface SimpleCatalog<E> {
  entries: E[]
  /** Number of files behind the entries (footer). */
  files: number
}

export interface SimpleSpec<E extends SimpleEntry> {
  id: string
  name: string
  about: CosmeticProvider['about']
  load(): Promise<SimpleCatalog<E>>
  /** Sidebar order: id, label, icon, group. Groups starting with "Cosmetics" are outfit slots. */
  categories: [string, string, string, string][]
  /** Filterable fields besides the name; shown only when some item has them. */
  fields: [string, string, FieldType][]
  image(e: E): Promise<string>
  model(e: E, opts: { raw: boolean; slim: boolean }): Promise<LoadedModel>
  sources(e: E): Promise<DownloadFile[]>
  info(e: E): Record<string, string | undefined>
  /** Everything the provider says about it, and the info rows that repeat some of it (see CosmeticProvider). */
  source(e: E): SourceGroup[] | Promise<SourceGroup[]>
  repeats?: Record<string, string>
  /** Bytes sources() will download, roughly. */
  estimate(e: E): number
  dress?(worn: E[], emote?: E): Promise<LoadedModel>
  /** Id of the category of emotes the outfit builder offers as poses. */
  emoteCategory?: string
  /** URL whose header holds the image size (Range request), for items shown as images. */
  measure?(e: E): string | undefined
  setup?: CosmeticProvider['setup']
}

export interface SimpleProvider<E> extends CosmeticProvider {
  entry(id: string): E | undefined
  /** Drops the catalog, so the next load() builds it again. */
  reset(): void
}

export function simpleProvider<E extends SimpleEntry>(spec: SimpleSpec<E>): SimpleProvider<E> {
  let catalog: SimpleCatalog<E> | undefined
  let byId = new Map<string, E>()
  let loading: Promise<void> | undefined
  const labels = new Map(spec.categories.map(([id, label]) => [id, label]))
  const entries = () => catalog?.entries ?? []
  const need = (item: CosmeticItem) => {
    const e = byId.get(item.id)
    if (!e) throw new Error(`Unknown item ${item.id}`)
    return e
  }

  const provider: SimpleProvider<E> = {
    id: spec.id,
    name: spec.name,
    available: true,
    about: spec.about,
    setup: spec.setup,
    emoteCategory: spec.emoteCategory ?? null,

    entry: (id) => byId.get(id),
    reset() {
      catalog = undefined
      loading = undefined
      byId = new Map()
    },

    load() {
      const mine = (loading ??= spec
        .load()
        .then((c) => {
          // A reset meanwhile (disconnect) makes this result stale.
          if (loading !== mine) return
          catalog = c
          byId = new Map(c.entries.map((e) => [e.item.id, e]))
          for (const { item } of c.entries) {
            item.fields.category = labels.get(item.category) ?? item.category
            item.fields.type = item.render === '3d' ? '3D' : item.render === 'image' ? '2D' : 'File'
          }
        })
        .catch((err) => {
          if (loading === mine) loading = undefined
          throw err
        }))
      return mine
    },

    categories(): CategoryDef[] {
      const counts = new Map<string, number>()
      for (const e of entries()) counts.set(e.item.category, (counts.get(e.item.category) ?? 0) + 1)
      const defs: CategoryDef[] = [{ id: EVERYTHING, count: entries().length, label: 'All', icon: 'pi-th-large', group: '' }]
      for (const [id, label, icon, group] of spec.categories) if (counts.has(id)) defs.push({ id, label, icon, group, count: counts.get(id)! })
      if (spec.dress) defs.push({ id: OUTFIT, count: entries().filter((e) => e.wearable).length, label: 'Outfit builder', icon: 'pi-user-edit', group: 'Tools' })
      return defs
    },

    fields(category): FieldDef[] {
      const list = provider.items(category)
      const all: [string, string, FieldType][] = [['category', 'Category', 'multi'], ['type', 'Type', 'multi'], ...spec.fields]
      const out: FieldDef[] = [{ key: 'name', label: 'Name', type: 'text' }]
      for (const [key, label, type] of all) {
        const values = list.map((it) => it.fields[key]).filter((v) => v !== undefined && v !== '')
        if (!values.length) continue
        out.push(type === 'multi' ? { key, label, type, options: [...new Set(values.flat().map(String))].sort() } : { key, label, type })
      }
      if (spec.measure && list.some((it) => it.render === 'image')) {
        out.push({ key: 'width', label: 'Image width (px)', type: 'number', lazy: true }, { key: 'height', label: 'Image height (px)', type: 'number', lazy: true })
      }
      return out
    },

    items: (category) => entries().filter((e) => category === EVERYTHING || e.item.category === category).map((e) => e.item),
    itemById: (id) => byId.get(id)?.item,
    imageUrl: async (item) => spec.image(need(item)),
    async loadModel(item, opts) {
      return spec.model(need(item), { raw: !!opts?.raw, slim: !!opts?.slim })
    },
    sourceFiles: async (item) => spec.sources(need(item)),
    estimateSize: (item) => {
      const e = byId.get(item.id)
      return e ? spec.estimate(e) : 0
    },
    async rawFile(item) {
      const f = (await spec.sources(need(item)))[0]
      if (!f) throw new Error(`${item.name} has no files`)
      return { name: f.name, url: URL.createObjectURL(new Blob([f.data.slice().buffer as ArrayBuffer])), size: f.data.byteLength }
    },
    async ensureDimensions(items, onProgress, signal) {
      const todo = items.filter((it) => it.render === 'image' && it.fields.width === undefined && byId.has(it.id))
      let done = 0
      onProgress(0, todo.length)
      const queue = [...todo]
      const worker = async () => {
        for (let it = queue.shift(); it && !signal.aborted; it = queue.shift()) {
          try {
            const url = spec.measure?.(byId.get(it.id)!)
            const size = url ? await fetchImageSize(url, signal, 1024) : undefined
            ;[it.fields.width, it.fields.height] = size ?? [0, 0]
          } catch {
            if (signal.aborted) return
          }
          onProgress(++done, todo.length)
        }
      }
      await Promise.all(Array.from({ length: 8 }, worker))
    },
    stats: () => ({ items: entries().length, files: catalog?.files ?? 0, indexes: [] }),
    source: async (item) => spec.source(need(item)),
    repeats: () => spec.repeats ?? {},
    info(item) {
      const e = byId.get(item.id)
      if (!e) return {}
      const rows: Record<string, string | undefined> = {
        Type: item.render === '3d' ? '3D model' : item.render === 'image' ? '2D image' : 'File',
        Category: String(item.fields.category ?? item.category),
        ...spec.info(e),
        Dimensions: item.fields.width ? `${item.fields.width} × ${item.fields.height} px` : undefined,
      }
      return Object.fromEntries(Object.entries(rows).filter((r): r is [string, string] => r[1] !== undefined && r[1] !== ''))
    },
  }
  if (spec.dress) {
    const dress = spec.dress
    provider.dressPlayer = (items, emote) => dress(items.map((it) => byId.get(it.id)).filter((e): e is E => !!e?.wearable), emote && byId.get(emote.id))
  }
  return provider
}

/** One blob: URL per key, made once; a failed download can be tried again. */
export function urlCache(bytes: (key: string) => Promise<BlobPart>, type: (key: string) => string) {
  const urls = new Map<string, Promise<string>>()
  return {
    get(key: string): Promise<string> {
      let p = urls.get(key)
      if (!p) {
        p = bytes(key).then((b) => URL.createObjectURL(new Blob([b], { type: type(key) })))
        p.catch(() => urls.delete(key))
        urls.set(key, p)
      }
      return p
    },
    clear() {
      for (const p of urls.values()) p.then(URL.revokeObjectURL, () => {})
      urls.clear()
    },
  }
}
