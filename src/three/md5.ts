// id Software's MD5 models (.md5mesh, .md5anim): skinned meshes with joints in object space, z up.
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Quaternion, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3, type Material } from 'three'

interface Joint {
  name: string
  parent: number
  pos: Vector3
  rot: Quaternion
}
interface Md5Part {
  /** u, v, first weight, weight count */
  verts: [number, number, number, number][]
  tris: [number, number, number][]
  /** joint, bias, position */
  weights: [number, number, Vector3][]
}
export interface Md5Mesh {
  joints: Joint[]
  parts: Md5Part[]
}
export interface Md5Anim {
  fps: number
  /** Joint names with their parent-relative transform per frame. */
  joints: string[]
  frames: { pos: Vector3; rot: Quaternion }[][]
}

/** Some exporters end lines with a lone carriage return. */
const unixLines = (s: string) => s.replace(/\r\n?/g, '\n')
/** Props out of use are parked hundreds of thousands of units away: they are collapsed instead. */
const PARKED = 1e4
const numbers = (s: string) => (s.match(/-?\d*\.?\d+(?:[eE][-+]?\d+)?/g) ?? []).map(Number)
/** Quaternions are stored without w, which is never positive. */
function quat(x: number, y: number, z: number): Quaternion {
  return new Quaternion(x, y, z, -Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)))
}
/** The `{ ... }` blocks that follow `name`, as lines. */
function blocks(text: string, name: string): string[][] {
  const out: string[][] = []
  const re = new RegExp(`^\\s*${name}\\b[^{\\n]*\\{([^}]*)\\}`, 'gm')
  for (const m of text.matchAll(re)) out.push(m[1]!.split('\n').map((l) => l.trim()).filter(Boolean))
  return out
}
/** Names may hold anything, digits included: they are read before the numbers. */
function named(line: string): { name: string; n: number[] } {
  const m = /^"([^"]*)"(.*)$/.exec(line)
  // Comments repeat the parent's name.
  return { name: m?.[1] ?? '', n: numbers((m?.[2] ?? line).split('//')[0]!) }
}

export function parseMd5Mesh(source: string): Md5Mesh {
  const text = unixLines(source)
  const joints = (blocks(text, 'joints')[0] ?? []).map((l) => {
    const { name, n } = named(l)
    return { name, parent: n[0]!, pos: new Vector3(n[1], n[2], n[3]), rot: quat(n[4]!, n[5]!, n[6]!) }
  })
  const parts = blocks(text, 'mesh').map((lines): Md5Part => {
    const p: Md5Part = { verts: [], tris: [], weights: [] }
    for (const l of lines) {
      const n = numbers(l.split('//')[0]!)
      if (l.startsWith('vert ')) p.verts[n[0]!] = [n[1]!, n[2]!, n[3]!, n[4]!]
      else if (l.startsWith('tri ')) p.tris.push([n[1]!, n[2]!, n[3]!])
      else if (l.startsWith('weight ')) p.weights[n[0]!] = [n[1]!, n[2]!, new Vector3(n[3], n[4], n[5])]
    }
    return p
  })
  if (!joints.length || !parts.length) throw new Error('not an MD5 mesh')
  return { joints, parts }
}

export function parseMd5Anim(source: string): Md5Anim {
  const text = unixLines(source)
  const hierarchy = (blocks(text, 'hierarchy')[0] ?? []).map(named)
  const base = (blocks(text, 'baseframe')[0] ?? []).map(numbers)
  const frames = blocks(text, 'frame').map((lines) => {
    const data = numbers(lines.join(' '))
    return hierarchy.map(({ n }, i) => {
      const v = [...base[i]!]
      // Bits 0-5: which of tx ty tz qx qy qz this frame replaces, from the joint's start index on.
      let at = n[2] ?? 0
      for (let b = 0; b < 6; b++) if ((n[1] ?? 0) & (1 << b)) v[b] = data[at++] ?? v[b]!
      return { pos: new Vector3(v[0], v[1], v[2]), rot: quat(v[3]!, v[4]!, v[5]!) }
    })
  })
  if (!frames.length) throw new Error('not an MD5 animation')
  return { fps: Number(/^\s*frameRate\s+(\d+)/m.exec(text)?.[1]) || 24, joints: hierarchy.map((h) => h.name), frames }
}

/** The mesh in bind pose, y up. `pose` sets the bones to a moment (seconds) of an animation, or back. */
export function buildMd5(mesh: Md5Mesh, material: Material): { object: Group; pose(anim: Md5Anim | undefined, s: number): void } {
  const object = new Group()
  object.rotation.x = -Math.PI / 2
  const bones = mesh.joints.map((j) => {
    const b = new Bone()
    b.name = j.name
    return b
  })
  const rest = mesh.joints.map((j) => {
    const p = mesh.joints[j.parent]
    if (!p) return { pos: j.pos.clone(), rot: j.rot.clone() }
    const inv = p.rot.clone().invert()
    return { pos: j.pos.clone().sub(p.pos).applyQuaternion(inv), rot: inv.multiply(j.rot) }
  })
  bones.forEach((b, i) => {
    b.position.copy(rest[i]!.pos)
    b.quaternion.copy(rest[i]!.rot)
    ;(bones[mesh.joints[i]!.parent] ?? object).add(b)
  })
  // Bound while everything is still at the origin, so the bind matrices are in the file's own space.
  const bind = new Group()
  bind.add(...bones.filter((_, i) => !mesh.joints[mesh.joints[i]!.parent]))
  bind.updateMatrixWorld(true)
  const skeleton = new Skeleton(bones)
  object.add(...bind.children)

  const v = new Vector3()
  for (const p of mesh.parts) {
    const pos: number[] = []
    const uv: number[] = []
    const index: number[] = []
    const weight: number[] = []
    for (const [u, t, first, count] of p.verts) {
      const at = new Vector3()
      const own = p.weights.slice(first, first + count)
      for (const [j, bias, wp] of own) at.addScaledVector(v.copy(wp).applyQuaternion(mesh.joints[j]!.rot).add(mesh.joints[j]!.pos), bias)
      pos.push(at.x, at.y, at.z)
      uv.push(u, t)
      const top = [...own].sort((a, b) => b[1] - a[1]).slice(0, 4)
      const sum = top.reduce((n, w) => n + w[1], 0) || 1
      for (let i = 0; i < 4; i++) {
        index.push(top[i]?.[0] ?? 0)
        weight.push((top[i]?.[1] ?? 0) / sum)
      }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geo.setAttribute('skinIndex', new Uint16BufferAttribute(index, 4))
    geo.setAttribute('skinWeight', new Float32BufferAttribute(weight, 4))
    // MD5 winds its triangles clockwise.
    geo.setIndex(p.tris.flatMap(([a, b, c]) => [a, c, b]))
    geo.computeVertexNormals()
    const m = new SkinnedMesh(geo, material)
    m.bind(skeleton, m.matrixWorld.clone())
    m.frustumCulled = false
    object.add(m)
  }

  return {
    object,
    pose(anim, s) {
      if (!anim) {
        bones.forEach((b, i) => {
          b.position.copy(rest[i]!.pos)
          b.quaternion.copy(rest[i]!.rot)
          b.scale.setScalar(1)
        })
        return
      }
      const f = (s * anim.fps) % anim.frames.length
      const a = anim.frames[Math.floor(f)]!
      const next = anim.frames[(Math.floor(f) + 1) % anim.frames.length]!
      bones.forEach((b, i) => {
        // The joints are listed in the same order; names settle it when they aren't.
        const k = anim.joints[i] === b.name ? i : anim.joints.indexOf(b.name)
        if (k < 0) return
        b.position.lerpVectors(a[k]!.pos, next[k]!.pos, f % 1)
        b.quaternion.slerpQuaternions(a[k]!.rot, next[k]!.rot, f % 1)
        const out = b.position.length() > PARKED
        b.scale.setScalar(out ? 0 : 1)
        if (out) b.position.set(0, 0, 0)
      })
    },
  }
}
