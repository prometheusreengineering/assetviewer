// Every row of the details panel as a field to filter and sort by. The rows come in three stages, by what it takes to
// know them for all items of a page: the provider's lists, a small file per item, or the whole model.
import { leavesOf, modelFacts } from './details'
import { detailValues } from './filtering'
import type { CosmeticItem, CosmeticProvider, FieldDef, FieldValue } from './providers/types'

export type Stage = 'lists' | 'files' | 'models'
const PREFIX: Record<Stage, string> = { lists: 'l|', files: 'f|', models: 'm|' }
/** A field's key says what must be read for it, so a link works before anything is known about its fields. */
export const stageOf = (key: string) => (Object.keys(PREFIX) as Stage[]).find((s) => key.startsWith(PREFIX[s]))
/** `f|Inside .gek.json|Attached bone` -> Attached bone; until its field is known, a chip shows this. */
export const nameOfKey = (key: string) => (stageOf(key) ? key.split('|').pop()! : key)

const OURS = 'Added by Asset Viewer'
/** Rows of info() that have a proper field already (as numbers, not as words), whatever its label. */
const COVERED = new Set(['type', 'category', 'dimensions', 'file size', 'duration', 'price', 'provider', 'files'])
const plain = (label: string) => label.toLowerCase().replace(/ \(.*\)$/, '').replace(/s$/, '')

const done: Record<Stage, WeakSet<CosmeticItem>> = { lists: new WeakSet(), files: new WeakSet(), models: new WeakSet() }
const dates = new Set<string>()

const ISO = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/
/** Numbers and dates are often written as text. */
function typed(key: string, v: unknown): string | number | boolean | undefined {
  if (v === null || v === undefined || v === '') return undefined
  if (typeof v === 'number' || typeof v === 'boolean') return v
  const s = String(v)
  if (/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(s)) return Number(s)
  if (ISO.test(s) && !Number.isNaN(Date.parse(s))) {
    dates.add(key)
    return Date.parse(s)
  }
  return s
}

function put(item: CosmeticItem, key: string, value: unknown) {
  const list = (Array.isArray(value) ? value.map((v) => (v === null || v === undefined ? '' : String(v))).filter(Boolean) : [typed(key, value)]).filter((v) => v !== undefined)
  if (!list.length) return
  let own = detailValues.get(item)
  if (!own) detailValues.set(item, (own = new Map()))
  const before = own.get(key)
  // Several of the same name (one per variant) are a list.
  if (before === undefined && !Array.isArray(value)) own.set(key, list[0] as FieldValue)
  else own.set(key, [...new Set([...(Array.isArray(before) ? before : before === undefined ? [] : [String(before)]), ...list.map(String)])])
}

/** Paths and names inside a file differ from item to item; as part of a field's name they'd make one for each. */
const general = (label: string) => label.split(' · ').map((s) => (/[/\\]|^lunar:/.test(s) ? 'File' : s)).join(' · ')

async function readOne(p: CosmeticProvider, item: CosmeticItem, stage: Stage) {
  if (stage === 'models') {
    if (item.render !== '3d') return
    const m = await p.loadModel(item)
    try {
      for (const [label, v] of Object.entries(modelFacts(m))) put(item, `m|${OURS}|${label}`, v)
    } finally {
      m.dispose()
    }
    return
  }
  const groups = (await p.source?.(item, { files: stage === 'files' })) ?? []
  // In All providers each client has lists of its own.
  const from = item.fields.provider ? `${item.fields.provider}: ` : ''
  for (const g of groups) {
    if (!!g.deep !== (stage === 'files')) continue
    for (const [label, v] of leavesOf(g.data, false)) put(item, `${PREFIX[stage]}${from}${g.kind ?? g.title}|${general(label)}`, v)
  }
  if (stage === 'lists') {
    const repeats = p.repeats?.(item) ?? {}
    for (const [label, v] of Object.entries(p.info?.(item) ?? {})) if (!repeats[label] && !COVERED.has(label.toLowerCase())) put(item, `l|${OURS}|${label}`, v)
  }
}

const AT_ONCE: Record<Stage, number> = { lists: 100, files: 16, models: 3 }
/** Reads what `stage` tells about the items; the ones read before are skipped. A failed one is tried again next time. */
export async function readDetails(p: CosmeticProvider, items: CosmeticItem[], stage: Stage, onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<void> {
  const todo = items.filter((it) => !done[stage].has(it))
  let n = 0
  let next = 0
  let breath = performance.now()
  const worker = async () => {
    while (next < todo.length && !signal.aborted) {
      const item = todo[next++]!
      try {
        await readOne(p, item, stage)
        done[stage].add(item)
      } catch {
        // It just has no value then.
      }
      onProgress(++n, todo.length)
      // Lists are in memory: without a pause thousands of items would hold up the page.
      if (performance.now() - breath > 12) {
        await new Promise((r) => setTimeout(r))
        breath = performance.now()
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(AT_ONCE[stage], todo.length) }, worker))
}

const SAMPLE = 30
/** Enough items, spread over the page, to see which fields their files have. */
export const sampleOf = (items: CosmeticItem[]) => (items.length <= SAMPLE ? items : Array.from({ length: SAMPLE }, (_, i) => items[Math.floor((i * items.length) / SAMPLE)]!))

const MODEL_FIELDS: [string, FieldDef['type']][] = [
  ['Triangles', 'number'],
  ['Texture frames', 'number'],
  ['Animations', 'text'],
  ['Plays for (s)', 'number'],
  ['Color variants', 'text'],
  ['Can be worn on', 'text'],
  ['Sounds', 'bool'],
  ['Files', 'text'],
  ['Files together (bytes)', 'number'],
]
/** More different values than this are searched as text rather than picked from a list. */
const MOST_OPTIONS = 150

/** The fields found so far among `items`, besides the ones the provider defines itself. */
export function detailFields(items: CosmeticItem[], own: FieldDef[]): FieldDef[] {
  const found = new Map<string, { number: boolean; bool: boolean; options: Set<string> }>()
  const unread = { l: false, f: false, m: false } as Record<string, boolean>
  for (const it of items) {
    if (!done.files.has(it)) unread.f = true
    if (it.render === '3d' && !done.models.has(it)) unread.m = true
    for (const [key, v] of detailValues.get(it) ?? []) {
      let f = found.get(key)
      if (!f) found.set(key, (f = { number: true, bool: true, options: new Set() }))
      if (typeof v !== 'number') f.number = false
      if (typeof v !== 'boolean') f.bool = false
      if (f.options.size <= MOST_OPTIONS) for (const x of Array.isArray(v) ? v : [String(v)]) f.options.add(x)
    }
  }
  const taken = new Set(own.map((f) => plain(f.label)))
  const out: FieldDef[] = []
  if (items.some((it) => it.render === '3d')) for (const [label, type] of MODEL_FIELDS) if (!found.has(`m|${OURS}|${label}`)) out.push({ key: `m|${OURS}|${label}`, label, type, group: OURS, lazy: true })
  for (const [key, f] of found) {
    const [stage, group, ...rest] = key.split('|')
    const label = rest.join('|')
    if (group === OURS && stage === 'l' && taken.has(plain(label))) continue
    const list = !unread[stage!] && f.options.size <= MOST_OPTIONS
    const type = f.bool ? 'bool' : f.number ? (dates.has(key) ? 'date' : 'number') : list ? 'multi' : 'text'
    out.push({ key, label, type, group, ...(type === 'multi' ? { options: [...f.options].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) } : {}), ...(unread[stage!] ? { lazy: true } : {}) })
  }
  // Ours first, then the lists, then what is in files; the fields of a group stay in the order the provider has them.
  const rank = (f: FieldDef) => (f.group === OURS ? 0 : f.key.startsWith('l|') ? 1 : 2)
  const groups = [...new Set(out.map((f) => f.group))]
  return out.sort((a, b) => rank(a) - rank(b) || groups.indexOf(a.group) - groups.indexOf(b.group))
}
