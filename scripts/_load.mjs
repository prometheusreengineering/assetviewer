import { readFileSync } from 'node:fs'

export const B = 'https://textures.lunarclientcdn.com'
export const P = 'assets/lunar/'
// The ids live in src/config.ts only.
export const INDEXES = readFileSync(new URL('../src/config.ts', import.meta.url), 'utf8').match(/\b[0-9a-f]{40}\b/g)
export async function loadFiles() {
  const files = new Map()
  for (const id of INDEXES) {
    const t = await (await fetch(`${B}/index/${id}`)).text()
    for (const l of t.split('\n')) { const [p, h] = l.split(' '); if (p && h) files.set(p, h) }
  }
  return files
}
export const text = async (files, p) => (await fetch(`${B}/file/${files.get(P + p)}`)).text()
