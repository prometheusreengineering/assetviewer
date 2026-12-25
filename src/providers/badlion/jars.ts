// Reads single files out of Badlion's asset jars (plain ZIPs, 443 MB together) without loading them whole.
import { inflateSync } from 'fflate'

export interface JarEntry {
  blob: Blob
  /** Local header of the file, and where the next thing in the archive starts. */
  start: number
  end: number
  deflated: boolean
  /** Stored size. */
  size: number
}
export type JarIndex = Map<string, JarEntry>

const TAIL = 22
const MAX_COMMENT = 0xffff
const view = async (b: Blob, start: number, end: number) => new DataView(await b.slice(start, end).arrayBuffer())

/** The files of one ZIP that `want` accepts. Throws when it isn't one. */
export async function readJar(blob: Blob, want: (path: string) => boolean): Promise<JarIndex> {
  const from = Math.max(0, blob.size - TAIL - MAX_COMMENT)
  const tail = await view(blob, from, blob.size)
  let eocd = tail.byteLength - TAIL
  while (eocd >= 0 && tail.getUint32(eocd, true) !== 0x06054b50) eocd--
  if (eocd < 0) throw new Error('not a ZIP archive')
  const dirSize = tail.getUint32(eocd + 12, true)
  const dirAt = tail.getUint32(eocd + 16, true)
  const dir = await view(blob, dirAt, dirAt + dirSize)
  const text = new TextDecoder()
  const all: { path: string; start: number; deflated: boolean; size: number; ok: boolean }[] = []
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50; ) {
    const method = dir.getUint16(p + 10, true)
    const nameLen = dir.getUint16(p + 28, true)
    all.push({
      path: text.decode(new Uint8Array(dir.buffer, p + 46, nameLen)),
      start: dir.getUint32(p + 42, true),
      size: dir.getUint32(p + 20, true),
      deflated: method === 8,
      ok: method === 0 || method === 8,
    })
    p += 46 + nameLen + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true)
  }
  const starts = [...all.map((e) => e.start), dirAt].sort((a, b) => a - b)
  const next = new Map(starts.map((s, i) => [s, starts[i + 1] ?? dirAt]))
  const out: JarIndex = new Map()
  for (const e of all) if (e.ok && !e.path.endsWith('/') && want(e.path)) out.set(e.path, { blob, start: e.start, end: next.get(e.start)!, deflated: e.deflated, size: e.size })
  return out
}

export async function readEntry(e: JarEntry): Promise<Uint8Array> {
  const buf = await e.blob.slice(e.start, e.end).arrayBuffer()
  const v = new DataView(buf)
  if (buf.byteLength < 30 || v.getUint32(0, true) !== 0x04034b50) throw new Error('damaged archive')
  const at = 30 + v.getUint16(26, true) + v.getUint16(28, true)
  const data = new Uint8Array(buf, at, Math.min(e.size, buf.byteLength - at))
  if (!e.deflated) return data
  // The browser's own unpacking runs off the main thread.
  if (typeof DecompressionStream === 'undefined') return inflateSync(data)
  const unpack = new DecompressionStream('deflate-raw')
  const out = new Response(unpack.readable).arrayBuffer()
  const writer = unpack.writable.getWriter()
  // Damaged data fails both ends; the reading one reports it.
  writer.write(data).catch(() => {})
  writer.close().catch(() => {})
  return new Uint8Array(await out)
}

/**
 * The indexed files as ONE Blob plus rows (path, start, end, deflated, size), to keep in IndexedDB: a record of
 * thousands of Blobs crashes Chrome when it is deleted (see essential/legacyStore.ts).
 */
export interface JarPack {
  blob: Blob
  index: [string, number, number, boolean, number][]
}
export function packJars(files: JarIndex): JarPack {
  let end = 0
  const index = [...files].map(([path, e]): JarPack['index'][number] => [path, end, (end += e.end - e.start), e.deflated, e.size])
  return { blob: new Blob([...files.values()].map((e) => e.blob.slice(e.start, e.end))), index }
}
export const unpackJars = (p: JarPack): JarIndex => new Map(p.index.map(([path, start, end, deflated, size]) => [path, { blob: p.blob, start, end, deflated, size }]))
export const packSize = (files: JarIndex) => [...files.values()].reduce((n, e) => n + e.end - e.start, 0)
