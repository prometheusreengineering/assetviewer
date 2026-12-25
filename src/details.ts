// Turns whatever a provider's catalog says about an item into rows for the details panel. Nothing is left out:
// a field that is empty or off is shown as such.
import type { Object3D } from 'three'
import type { FieldValue, LoadedModel } from './providers/types'
import { formatBytes } from './format'

export type Row = [label: string, value: string]

const WORDS: Record<string, string> = { id: 'ID', url: 'URL', uuid: 'UUID', sha1: 'SHA-1', sha256: 'SHA-256', gui: 'GUI', rgb: 'RGB' }

/** `releasedAt` -> Released at, `cover_url` -> Cover URL. Names with spaces, paths and CONSTANTS stay as they are. */
export function labelOf(key: string): string {
  if (/[\s/:.#-]/.test(key) || /^[^a-z]*$/.test(key)) return key
  const words = key
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .split(/[_ ]+/)
    .filter(Boolean)
    .map((w) => WORDS[w.toLowerCase()] ?? (/^[A-Z]{2,}s?$/.test(w) ? w : w.toLowerCase()))
  const s = words.join(' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const isObject = (v: unknown): v is object => typeof v === 'object' && v !== null
const text = (v: unknown) => (v === null || v === undefined || v === '' ? 'None' : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v))

type Leaf = [label: string, value: unknown]
/** Every value in `data` with the names that lead to it: "Variants 2 · Name", or "Variants · Name" without `numbered`. */
export function leavesOf(data: unknown, numbered = true, path = ''): Leaf[] {
  const here = path || 'Value'
  if (!isObject(data)) return [[here, data]]
  if (Array.isArray(data)) {
    if (!data.some(isObject)) return [[here, data]]
    return data.flatMap((v, i) => leavesOf(v, numbered, numbered ? `${path} ${i + 1}`.trim() : path))
  }
  const entries = Object.entries(data)
  if (!entries.length) return path ? [[path, null]] : []
  return entries.flatMap(([k, v]) => leavesOf(v, numbered, path ? `${path} · ${labelOf(k)}` : labelOf(k)))
}
export const rowsOf = (data: unknown): Row[] => leavesOf(data).map(([label, v]) => [label, Array.isArray(v) ? v.map(text).join(', ') || 'None' : text(v)])

interface Drawn extends Object3D {
  geometry?: { index: { count: number } | null; attributes: { position?: { count: number } } }
}

/** What only shows once the model is there, to filter by. */
export function modelFacts(m: LoadedModel): Record<string, FieldValue> {
  let triangles = 0
  m.object.traverse((o) => {
    const g = (o as Drawn).geometry
    if (g && (o as Drawn & { isMesh?: boolean }).isMesh) triangles += (g.index?.count ?? g.attributes.position?.count ?? 0) / 3
  })
  return {
    Triangles: Math.round(triangles),
    'Texture frames': m.frames,
    Animations: m.states,
    ...(m.timeline ? { 'Plays for (s)': Math.round(m.timeline.duration * 100) / 100 } : {}),
    'Color variants': m.variants && m.variants.length > 1 ? m.variants : [],
    'Can be worn on': m.sides && m.sides.length > 1 ? m.sides : [],
    Sounds: !!m.hasSound,
    Files: m.files.map((f) => f.name),
    'Files together (bytes)': m.files.reduce((n, f) => n + f.data.byteLength, 0),
  }
}

/** The same as rows to read, without the ones that say nothing. */
export function modelRows(m: LoadedModel): Row[] {
  const { 'Files together (bytes)': bytes, 'Plays for (s)': seconds, Triangles: triangles, ...rest } = modelFacts(m)
  const rows: Row[] = [['Triangles', triangles!.toLocaleString('en')]]
  if (m.frames > 1) rows.push(['Texture frames', String(m.frames)])
  if (m.states.length) rows.push(['Animations', m.states.join(', ')])
  if (seconds !== undefined) rows.push(['Plays for', `${seconds} s`])
  for (const k of ['Color variants', 'Can be worn on'] as const) if ((rest[k] as string[]).length) rows.push([k, (rest[k] as string[]).join(', ')])
  if (m.hasSound) rows.push(['Sounds', 'Yes'])
  if (m.files.length) rows.push(['Files', m.files.map((f) => f.name).join(', ')], ['Files together', formatBytes(bytes as number)])
  return rows
}
