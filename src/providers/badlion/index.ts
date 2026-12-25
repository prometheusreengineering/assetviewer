import { del, get, set } from 'idb-keyval'
import { Group } from 'three'
import { ref } from 'vue'
import { mimeOf } from '../../three/animatedImage'
import { lazyStore, pickedFiles, type LocalSetup, type LocalState } from '../localFiles'
import { lunarHashOf } from '../lunar'
import { dressPlayer } from '../lunar/dress'
import { describe } from '../meta'
import { fileGroup } from '../source'
import { simpleProvider, urlCache } from '../simple'
import type { DownloadFile, LoadedModel } from '../types'
import { BADLION_CATEGORIES, buildBadlionCatalog, COSMETICS_JSON, mergeDumps, MODELS_JSON, ROOT, type BadlionEntry, type RawCosmetic, type RawModels, type RawRegistry } from './catalog'
import { packJars, packSize, readEntry, readJar, unpackJars, type JarIndex, type JarPack } from './jars'
import { loadBadlion } from './model'

// Nothing of Badlion's is hosted or named here: catalog and files are read from the viewer's own jars.
const COPY_KEY = 'assetviewer.badlion.files'
const kv = lazyStore('assetviewer-badlion')
interface Dump {
  type: string
  cosmetic: RawCosmetic
}
interface StoredCopy {
  jars: JarPack
  dumps: Dump[]
}

let jars: JarIndex | undefined
let dumps: Dump[] = []
export const badlionState = ref<LocalState>({ connected: false })

const isManifest = (p: string) => p.endsWith(COSMETICS_JSON) || p.endsWith(MODELS_JSON)
const wanted = (p: string) => isManifest(p) || (p.startsWith(ROOT) && /\.(avif|png|obj|md5mesh|md5anim)$/.test(p))

/** The cosmetic files in the picked folder's jars. */
export async function indexJars(files: File[]): Promise<JarIndex> {
  const list = files.filter((f) => /\.jar$/i.test(f.name))
  if (!list.length) throw new Error('That folder has no .jar files (expected data0.jar, data1.jar, ... in assets/blclient/objects).')
  const out: JarIndex = new Map()
  const read = await Promise.all(list.map((f) => readJar(f, wanted).catch((e) => Promise.reject(new Error(`${f.name}: ${e instanceof Error ? e.message : e}`)))))
  for (const jar of read) for (const [path, e] of jar) out.set(path, e)
  if (![...out.keys()].some((p) => p.endsWith(COSMETICS_JSON))) throw new Error('The jars in that folder have no Badlion Client cosmetics catalog.')
  return out
}
// The size of the copy is asked for before the folder is connected; the jars are indexed once for both.
let indexed: { files: File[]; index: Promise<JarIndex> } | undefined
function indexOnce(files: File[]): Promise<JarIndex> {
  if (indexed?.files !== files) indexed = { files, index: indexJars(files) }
  return indexed.index
}

/** `<TYPE>/<id>.json`, one cosmetic each; unreadable files are skipped. */
async function readDumps(files: File[]): Promise<Dump[]> {
  const out = await Promise.all(
    pickedFiles(files).map(async ({ path, file }) => {
      const m = /(?:^|\/)([A-Z][A-Z_]*)\/[^/]+\.json$/.exec(path)
      if (!m) return undefined
      try {
        return { type: m[1]!, cosmetic: JSON.parse(await file.text()) as RawCosmetic }
      } catch {
        return undefined
      }
    }),
  )
  return out.filter((d) => !!d)
}

export async function connect(files: Record<string, File[]>, remember: boolean): Promise<void> {
  const [index, list] = await Promise.all([indexOnce(files.objects ?? []), readDumps(files.dumps ?? [])])
  jars = index
  dumps = list
  pictures.clear()
  provider.reset()
  // A broken catalog shows here, in the setup panel, not on an empty page.
  try {
    await provider.load()
  } catch (e) {
    jars = undefined
    badlionState.value = { connected: false }
    throw e
  }
  badlionState.value = { connected: true }
  if (!remember) return
  try {
    await set(COPY_KEY, { jars: packJars(index), dumps: list } satisfies StoredCopy, kv())
    badlionState.value = { ...badlionState.value, remembered: true }
  } catch (err) {
    badlionState.value = { ...badlionState.value, error: `Could not keep a copy: ${err}` }
  }
}

async function restore(): Promise<void> {
  let stored: StoredCopy | undefined
  try {
    stored = await get<StoredCopy>(COPY_KEY, kv())
  } catch {
    return
  }
  if (!stored?.jars?.index.length || jars) return
  jars = unpackJars(stored.jars)
  dumps = stored.dumps ?? []
  badlionState.value = { connected: true, remembered: true }
}

const bytes = async (path: string): Promise<ArrayBuffer> => {
  const e = jars?.get(ROOT + path)
  if (!e) throw new Error(`Not in your Badlion Client files: ${path}`)
  return (await readEntry(e)).slice().buffer as ArrayBuffer
}
const pictures = urlCache(bytes, mimeOf)

/** The item with its texture variants (a sword's materials, a cloak's elytra) in the modal's picker. */
async function model(e: BadlionEntry, raw: boolean): Promise<LoadedModel> {
  const load = (name: string) => loadBadlion(e, bytes, name, raw)
  let current = await load(e.textures[0]!.name)
  const object = new Group()
  object.add(current.object)
  let asked = 0
  let gone = false
  const out: LoadedModel = {
    object,
    files: raw ? [] : await sources(e),
    get frames() {
      return current.frames
    },
    get states() {
      return current.states
    },
    get state() {
      return current.state
    },
    setState: (s) => current.setState(s),
    tick: (ms) => current.tick(ms),
    dispose() {
      gone = true
      current.dispose()
    },
  }
  if (e.textures.length > 1) {
    out.variants = e.textures.map((t) => t.name)
    out.variant = out.variants[0]
    out.setVariant = async (name) => {
      if (name === out.variant || !out.variants!.includes(name)) return
      const mine = ++asked
      out.variant = name
      const next = await load(name)
      // Another one was chosen, or the window closed, while this one loaded.
      if (gone || mine !== asked) return next.dispose()
      object.remove(current.object)
      current.dispose()
      current = next
      object.add(next.object)
    }
  }
  return out
}

const filesOf = (e: BadlionEntry) => [
  ...new Set([...e.parts.flatMap((p) => [p.path, p.texture]), ...e.textures.map((t) => t.path), ...e.anims.map((a) => a.path), ...(e.overlay ? [e.overlay] : []), ...(e.gui ? [e.gui] : [])]),
]

async function sources(e: BadlionEntry): Promise<DownloadFile[]> {
  const files = await Promise.all(filesOf(e).map(async (p) => ({ name: p, data: new Uint8Array(await bytes(p)) })))
  // A single picture stays a single file; otherwise the entry's own data comes along.
  if (e.kind === 'image' && files.length === 1) return files.map((f) => ({ ...f, name: f.name.split('/').pop()! }))
  return [...files, { name: `${e.item.id}.json`, data: new TextEncoder().encode(JSON.stringify(e.raw, null, 2)) }]
}

const provider = simpleProvider<BadlionEntry>({
  ...describe('badlion'),
  categories: BADLION_CATEGORIES,
  fields: [
    ['model', 'Model', 'multi'],
    ['animatedTexture', 'Animated texture', 'bool'],
    ['chroma', 'Chroma', 'bool'],
    ['elytra', 'Has an elytra', 'bool'],
    ['id', 'ID', 'number'],
  ],
  async load() {
    if (!jars) await restore()
    if (!jars) return { entries: [], files: 0 }
    const manifest = async <T>(name: string) => {
      const path = [...jars!.keys()].find((p) => p.endsWith(name))
      return path ? (JSON.parse(new TextDecoder().decode(await readEntry(jars!.get(path)!))) as T) : undefined
    }
    const [registry, models] = await Promise.all([manifest<{ registeredCosmetics?: RawRegistry }>(COSMETICS_JSON), manifest<{ modelData?: RawModels }>(MODELS_JSON)])
    const files = new Set([...jars.keys()].filter((p) => p.startsWith(ROOT)).map((p) => p.slice(ROOT.length)))
    const c = buildBadlionCatalog(mergeDumps(registry?.registeredCosmetics ?? {}, dumps), models?.modelData ?? {}, files)
    if (!c.entries.length) throw new Error('The Badlion Client catalog has no cosmetics.')
    return c
  },
  image: (e) => pictures.get(e.gui ?? e.textures[0]!.path),
  model: (e, { raw }) => model(e, raw),
  sources,
  estimate: (e) => [...e.parts.map((p) => p.path), ...e.textures.map((t) => t.path)].reduce((n, p) => n + (jars?.get(ROOT + p)?.size ?? 0), 0),
  info: (e) => ({
    ID: String(e.raw.cosmeticId),
    Model: e.raw.modelName,
    'Texture frames': (e.raw.animationData?.frames ?? 1) > 1 ? String(e.raw.animationData!.frames) : undefined,
    Chroma: e.raw.allowChroma ? 'Yes' : undefined,
    'Has an elytra': e.item.fields.elytra ? 'Yes' : undefined,
    'Drawn as': { model: 'Its own model', cape: 'The cape model', dragon: 'The dragon wing model', image: 'A picture', data: undefined }[e.kind],
  }),
  source: (e) => [
    { title: 'Cosmetics catalog', data: { type: e.type, ...e.raw } },
    ...(e.def ? [{ title: 'Model settings', data: e.def }] : []),
    ...filesOf(e).map((path) => fileGroup(path, { path, 'Stored size (bytes)': jars?.get(ROOT + path)?.size })),
  ],
  repeats: { ID: 'Cosmetic ID', Model: 'Model name', 'Texture frames': 'Animation data · Frames', Chroma: 'Allow chroma' },
  async dress(worn) {
    const hashOf = await lunarHashOf()
    return dressPlayer(worn.map((e) => ({ kind: 'badlion', item: e.item, e })), undefined, undefined, hashOf, (w) => model(w.e, true))
  },
  setup: {
    state: badlionState,
    needed: () => !jars,
    async disconnect() {
      try {
        await del(COPY_KEY, kv())
      } catch {
        // No IndexedDB here: then there is no copy either.
      }
      jars = undefined
      dumps = []
      indexed = undefined
      pictures.clear()
      provider.reset()
      badlionState.value = { connected: false }
    },
    title: 'Badlion Client cosmetics from your own files',
    lead: 'Badlion Client has no public cosmetics index, and this site hosts none of its files. Choose the folder with its asset files from your Minecraft install instead. It is read right here in your browser; nothing is uploaded.',
    hint: 'The dumps written by the Prometheus patch are optional: they replace the catalog inside the asset files, which can be older.',
    folders: [
      { id: 'objects', label: 'Asset files', path: '%APPDATA%\\.minecraft\\assets\\blclient\\objects' },
      { id: 'dumps', label: 'Dumps folder', path: '%APPDATA%\\.minecraft\\prometheus\\badlion\\dumps', optional: true },
    ],
    connect,
    copySize: async (files) => packSize(await indexOnce(files.objects ?? [])),
  } satisfies LocalSetup,
})
export const badlionProvider = provider

// Dev only: headless checks can't click a folder picker, so they hand the files over directly.
if (import.meta.env.DEV && typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__badlion = { connect, provider, bytes }
}
