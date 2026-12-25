// Wavefront OBJ, as far as cosmetics use it: the same triangles three's OBJLoader makes, as plain arrays. It runs in a
// worker (decode.worker.ts), so nothing here may import three.js.

/** One object (`o` or `g`) of a file: three corners a triangle. */
export interface ObjPart {
  name: string
  position: Float32Array
  normal: Float32Array
  uv?: Float32Array
}

interface Open {
  name: string
  position: number[]
  normal: number[]
  uv: number[]
  hasUv: boolean
}

export function parseObj(text: string): ObjPart[] {
  const v: number[] = []
  const vt: number[] = []
  const vn: number[] = []
  const open = (name = ''): Open => ({ name, position: [], normal: [], uv: [], hasUv: false })
  let part = open()
  const parts = [part]
  /** Where a corner's values start: counted from 1, or back from the last one so far. */
  const at = (index: string | undefined, list: number[], size: number) => {
    if (!index) return -1
    const i = parseInt(index, 10)
    return (i >= 0 ? i - 1 : i + list.length / size) * size
  }
  const triangle = (corners: string[][]) => {
    const [a, b, c] = corners.map((k) => at(k[0], v, 3)) as [number, number, number]
    for (const i of [a, b, c]) part.position.push(v[i]!, v[i + 1]!, v[i + 2]!)
    if (corners[0]![1]) part.hasUv = true
    for (const k of corners) {
      const i = at(k[1], vt, 2)
      part.uv.push(i < 0 ? 0 : vt[i]!, i < 0 ? 0 : vt[i + 1]!)
    }
    if (corners[0]![2]) {
      for (const k of corners) {
        const i = at(k[2], vn, 3)
        part.normal.push(vn[i]!, vn[i + 1]!, vn[i + 2]!)
      }
      return
    }
    // Without normals of its own a face is flat.
    const [x1, y1, z1] = [v[c]! - v[b]!, v[c + 1]! - v[b + 1]!, v[c + 2]! - v[b + 2]!]
    const [x2, y2, z2] = [v[a]! - v[b]!, v[a + 1]! - v[b + 1]!, v[a + 2]! - v[b + 2]!]
    const [x, y, z] = [y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2]
    const length = Math.hypot(x, y, z) || 1
    for (let i = 0; i < 3; i++) part.normal.push(x / length, y / length, z / length)
  }

  for (const raw of text.replace(/\\\r?\n/g, '').split('\n')) {
    const line = raw.trim()
    const [kind, ...data] = line.split(/\s+/)
    if (kind === 'v') v.push(+data[0]!, +data[1]!, +data[2]!)
    else if (kind === 'vt') vt.push(+data[0]!, +data[1]!)
    else if (kind === 'vn') vn.push(+data[0]!, +data[1]!, +data[2]!)
    else if (kind === 'f') {
      const corners = data.map((k) => k.split('/'))
      for (let i = 1; i < corners.length - 1; i++) triangle([corners[0]!, corners[i]!, corners[i + 1]!])
    } else if (kind === 'o' || kind === 'g') parts.push((part = open(data.join(' '))))
  }
  return parts
    .filter((p) => p.position.length)
    .map((p) => ({ name: p.name, position: new Float32Array(p.position), normal: new Float32Array(p.normal), uv: p.hasUv ? new Float32Array(p.uv) : undefined }))
}
