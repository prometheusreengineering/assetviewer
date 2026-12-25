// Turns whatever a provider's catalog says about an item into rows for the details panel. Nothing is left out:
// a field that is empty or off is shown as such.
import type { Object3D } from 'three'
import type { LoadedModel } from './providers/types'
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

/** Every value in `data`; nested ones carry the names that lead to them: "Variants 2 · Name". */
export function rowsOf(data: unknown, path = ''): Row[] {
  if (!isObject(data)) return [[path || 'Value', text(data)]]
  if (Array.isArray(data)) {
    if (!data.length) return [[path || 'Value', 'None']]
    if (!data.some(isObject)) return [[path || 'Value', data.map(text).join(', ')]]
    return data.flatMap((v, i) => rowsOf(v, `${path} ${i + 1}`.trim()))
  }
  const entries = Object.entries(data)
  if (!entries.length) return path ? [[path, 'None']] : []
  return entries.flatMap(([k, v]) => rowsOf(v, path ? `${path} · ${labelOf(k)}` : labelOf(k)))
}

interface Drawn extends Object3D {
  geometry?: { index: { count: number } | null; attributes: { position?: { count: number } } }
}

/** What only shows once the model is there. */
export function modelRows(m: LoadedModel): Row[] {
  let triangles = 0
  m.object.traverse((o) => {
    const g = (o as Drawn).geometry
    if (g && (o as Drawn & { isMesh?: boolean }).isMesh) triangles += (g.index?.count ?? g.attributes.position?.count ?? 0) / 3
  })
  const rows: Row[] = [['Triangles', Math.round(triangles).toLocaleString('en')]]
  if (m.frames > 1) rows.push(['Texture frames', String(m.frames)])
  if (m.states.length) rows.push(['Animations', m.states.join(', ')])
  if (m.timeline) rows.push(['Plays for', `${Math.round(m.timeline.duration * 100) / 100} s`])
  if (m.variants && m.variants.length > 1) rows.push(['Color variants', m.variants.join(', ')])
  if (m.sides && m.sides.length > 1) rows.push(['Can be worn on', m.sides.join(', ')])
  if (m.hasSound) rows.push(['Sounds', 'Yes'])
  if (m.files.length) {
    rows.push(['Files', m.files.map((f) => f.name).join(', ')])
    rows.push(['Files together', formatBytes(m.files.reduce((n, f) => n + f.data.byteLength, 0))])
  }
  return rows
}
