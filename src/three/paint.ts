import { Color, Mesh, type MeshLambertMaterial, type Object3D } from 'three'
import type { Bone } from './geoModel'

export interface Paint {
  /** Multiplied with the texture (hex, `ff8800`). */
  color?: string
  /** Own light, 0 (lit by the scene) to 1 (full-bright). */
  glow?: number
  /** Cycles through the hues, one turn in this many ms. */
  rainbowMs?: number
}

/** The meshes of a bone itself, not of its child bones (rotated cubes sit in an unnamed holder). */
export function ownMeshes(bone: Object3D): Mesh[] {
  const out: Mesh[] = []
  for (const c of bone.children) {
    if (c instanceof Mesh) out.push(c)
    else if (!c.name) for (const m of c.children) if (m instanceof Mesh) out.push(m)
  }
  return out
}

/**
 * Gives bones their own tint and glow (Laby Client's `color_1_a` and `glow_a`, PolyPlus's `orb.glow15`), which
 * the clients read from the bone names. Clones share the base material's texture, so its frames stay in step.
 */
export function paintBones(bones: Map<string, Bone>, base: MeshLambertMaterial, paintOf: (name: string) => Paint | undefined) {
  const made = new Map<string, { material: MeshLambertMaterial; paint: Paint }>()
  for (const [name, bone] of bones) {
    const paint = paintOf(name)
    if (!paint || (!paint.color && !paint.glow && !paint.rainbowMs)) continue
    const key = JSON.stringify(paint)
    let m = made.get(key)
    if (!m) {
      const material = base.clone()
      // clone() leaves the shader patch out
      material.onBeforeCompile = base.onBeforeCompile
      m = { material, paint }
      apply(material, new Color(`#${paint.color ?? 'ffffff'}`), paint.glow ?? 0)
      made.set(key, m)
    }
    for (const mesh of ownMeshes(bone.group)) mesh.material = m.material
  }
  const cycling = [...made.values()].filter((m) => m.paint.rainbowMs)
  const hue = new Color()
  return {
    /** Colours change over time. */
    cycles: cycling.length > 0,
    tick(ms: number) {
      for (const { material, paint } of cycling) apply(material, hue.setHSL((ms % paint.rainbowMs!) / paint.rainbowMs!, 1, 0.5), paint.glow ?? 0)
    },
    dispose() {
      for (const { material } of made.values()) material.dispose()
    },
  }
}

function apply(m: MeshLambertMaterial, tint: Color, glow: number) {
  m.color.copy(tint).multiplyScalar(1 - glow)
  if (!glow) return
  m.emissiveMap = m.map
  m.emissive.copy(tint).multiplyScalar(glow)
}
