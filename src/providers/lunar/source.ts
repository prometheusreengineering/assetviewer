// Everything Lunar Client's own files say about an item. The catalog keeps only what the page needs, so this reads
// the originals again (they are in the browser's cache by then).
import { getFileJson, getFileText, getIndexBuffer } from '../../cdn'
import { LUNAR_INDEXES } from '../../config'
import { fileGroup, insideGroup } from '../source'
import type { SourceGroup } from '../types'
import { PREFIX, type LunarCatalog, type LunarEntry } from './catalog'

type Raw = Record<string, unknown>
const strip = (r: string) => r.replace(/^lunar:/, '')

const once = new Map<string, Promise<unknown>>()
/** Read and parsed once; a failed read can be tried again. */
function kept<T>(key: string, make: () => Promise<T>): Promise<T> {
  let p = once.get(key) as Promise<T> | undefined
  if (!p) {
    p = make()
    p.catch(() => once.delete(key))
    once.set(key, p)
  }
  return p
}

/** `path sha1 size mtime`; the last index has the last word, as in the catalog. */
const indexLines = () =>
  kept('index', async () => {
    const lines = new Map<string, string[]>()
    for (const id of LUNAR_INDEXES) {
      for (const line of new TextDecoder().decode(await getIndexBuffer(id)).split('\n')) {
        const cells = line.trim().split(' ')
        if (cells.length > 1) lines.set(cells[0]!, cells)
      }
    }
    return lines
  })

/** The older catalog has no header; the columns nobody could name keep their number. */
const CSV = ['id', 'morph', 'morphDuration', 'name', 'Column 5', 'Column 6', 'category', 'indexType', 'resource', 'Column 10', 'tags', 'colors']

/** Every "lunar:..." file a .gek.json names (a `model` map has the paths as its keys). */
export function referencesIn(v: unknown): string[] {
  if (typeof v === 'string') return v.startsWith('lunar:') ? [strip(v)] : []
  if (!v || typeof v !== 'object') return []
  const keys = Array.isArray(v) ? [] : Object.keys(v).flatMap(referencesIn)
  return [...keys, ...Object.values(v).flatMap(referencesIn)]
}

/** `files`: also read the item's own small files. */
export async function lunarSource(c: LunarCatalog, e: LunarEntry, files = true): Promise<SourceGroup[]> {
  const hash = (rel: string) => c.files.get(PREFIX + rel)
  const json = async <T>(rel: string): Promise<T | undefined> => {
    const h = hash(rel)
    return h ? kept(h, () => getFileJson<T>(h)) : undefined
  }
  const groups: SourceGroup[] = []
  const push = (title: string, data: unknown, kind?: string) => data !== undefined && groups.push({ title, data, ...(kind ? { kind } : {}) })
  /** A list by one of its fields: every item of a page may ask. */
  const listed = (rel: string, key: (x: Raw) => string) =>
    kept(`by ${hash(rel)}`, async () => new Map(((await json<Raw[]>(rel)) ?? []).map((x) => [key(x), x])))
  const file = (x: Raw) => strip(String(x.resource))
  const particles = async (name: unknown) => {
    if (typeof name === 'string' && name) push('Particle effect', (await json<Raw>('particles/configuration.json'))?.[name])
  }

  const paths = new Set([e.path])
  if (e.kind === 'emote') {
    const em = c.emotes?.emotes.find((x) => `emote:${x.id}` === e.item.id)
    push('Emote list', em)
    const more = em?.meshes?.length ? (await json<{ meshes?: Raw }>('emotes/models/entity/default.json'))?.meshes : undefined
    for (const m of em?.meshes ?? []) {
      const def = (c.emotes!.meshes?.[m.name] ?? more?.[m.name]) as { texture?: string } | undefined
      push(`Prop ${m.name}`, def, 'Props')
      if (def?.texture) paths.add(strip(def.texture))
    }
    await particles(em?.morph)
  } else {
    const cosmetic = (await listed('cosmetics.json', (x) => String(x.id))).get(e.item.id)
    push('Cosmetics catalog', cosmetic)
    if (e.item.id.startsWith('res:')) {
      push('Badge list', (await listed('badges.json', file)).get(e.path))
      push('Spray list', (await listed('sprays.json', file)).get(e.path))
    } else {
      const csv = hash('cosmetics/index')
      const row = csv && (await kept(csv, async () => new Map((await getFileText(csv)).split('\n').map((l) => l.trim().split(',')).map((r) => [r[0]!, r])))).get(e.item.id)
      if (row) push('Older catalog', Object.fromEntries(row.map((v, i) => [CSV[i] ?? `Column ${i + 1}`, v])))
      const of = async (file: string, key: string) => (await json<Raw>(`cosmetics/indexes/${file}.json`))?.[key]
      if (e.modelKey) push('Model settings', (await of('hats', e.modelKey)) ?? (await of('bodywear', e.modelKey)))
      push('Particle settings', await of('cosmetic_morphs', e.item.id))
      push('Shader', await of('shader_textures', e.path))
      await particles(cosmetic?.morph || row?.[1])
    }
  }

  // The item's files: what the index says of each, and what is written in the ones that describe it.
  const model = c.objs.get(e.modelKey)
  if (e.kind === 'obj' && model) paths.add(model.slice(PREFIX.length))
  const inside: SourceGroup[] = []
  const read = async (rel: string) => {
    const data = await json<unknown>(rel).catch(() => undefined)
    if (data !== undefined) inside.push(insideGroup(rel, data))
    return data
  }
  const listedPaths = new Set(paths)
  if (e.kind === 'gek' && files) for (const r of referencesIn(await read(e.path))) paths.add(r)
  const lines = await indexLines()
  for (const rel of paths) {
    const line = lines.get(PREFIX + rel)
    if (!line) continue
    const [, sha1, size, time] = line
    groups.push(fileGroup(rel, { path: rel, sha1, 'Size (bytes)': Number(size), ...(Number(time) ? { modified: new Date(Number(time) * 1000).toISOString() } : {}) }, listedPaths.has(rel) ? {} : { deep: true }))
    if (!files) continue
    if (hash(rel + '.mcmeta')) await read(rel + '.mcmeta')
    if (rel.endsWith('.display.json')) await read(rel)
  }
  return [...groups, ...inside]
}
