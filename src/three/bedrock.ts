// Bedrock geometry + texture + animations -> LoadedModel, for models whose place on the player is known.
import { Box3, Group, type Object3D } from 'three'
import type { LoadedModel } from '../providers/types'
import type { AnimFile } from './animation/bedrockAnim'
import { fitObject } from './fit'
import type { GeoFile } from './geoModel'
import { paintBones, type Paint } from './paint'
import { buildRig, finish, stackedFrames, singleFrame, type FrameLayout, type Rig } from './rig'

export type Part = 'head' | 'body' | 'rightarm' | 'leftarm' | 'rightleg' | 'leftleg'

export interface BedrockSource {
  geo: GeoFile
  bitmap: ImageBitmap
  layout?: FrameLayout
  anim?: AnimFile
  preferred?: string[]
  /** Moves the model into player space (file px) under the bones it follows; runs on the built root. */
  place?: (root: Object3D) => void
  paint?: (bone: string) => Paint | undefined
  /** Bones the client hides. */
  hidden?: (bone: string) => boolean
  raw: boolean
  /** Fit into the viewer's frame; off when the caller still adds to the model. */
  fit?: boolean
}

/** Frames stacked in a texture taller than the geometry says it is. */
export function stackOf(bitmap: { width: number; height: number }, geo: GeoFile, frameMs: number): FrameLayout {
  const d = geo['minecraft:geometry']?.[0]?.description
  const n = Math.round(bitmap.height / bitmap.width / ((d?.texture_height ?? 16) / (d?.texture_width ?? 16)))
  return n > 1 ? stackedFrames(n, frameMs) : singleFrame()
}

/** Puts `root`'s bones under one `anchor_<part>` group (dress.ts hangs those on the player, `ownSize` ones not grown to clear the skin: pets). */
export function anchorAll(root: Object3D, part: Part, at: [number, number, number] = [0, 0, 0], scale = 1, ownSize = false): Group {
  const g = new Group()
  g.userData.ownSize = ownSize
  g.name = `anchor_${part}`
  g.position.set(...at)
  g.scale.setScalar(scale)
  g.add(...root.children)
  root.add(g)
  return g
}

/** Boots: every bone that lies wholly on one side follows that leg; bones spanning both are searched further. */
export function anchorLegs(root: Object3D) {
  root.updateMatrixWorld(true)
  const visit = (parent: Object3D) => {
    for (const o of [...parent.children]) {
      const b = new Box3().setFromObject(o)
      if (b.isEmpty()) continue
      const mid = (b.min.x + b.max.x) / 2
      const across = Math.min(b.max.x, -b.min.x) > (b.max.x - b.min.x) * 0.25
      if (across && o.children.some((c) => c.name)) {
        visit(o)
        continue
      }
      const g = new Group()
      // File x is the player's: the right leg is at -x.
      g.name = mid < 0 ? 'anchor_rightleg' : 'anchor_leftleg'
      parent.add(g)
      g.add(o)
    }
  }
  visit(root)
}

export function bedrockModel(s: BedrockSource): LoadedModel & { rig: Rig } {
  const rig = buildRig(s.geo, s.bitmap, s.layout ?? singleFrame(), [], {
    animFile: s.anim,
    lib: new Map(),
    preferred: s.preferred,
    raw: true,
    flipU: true,
    prep: (root) => {
      s.place?.(root)
      // Bedrock geometry is x-mirrored and faces -z, like Lunar's geks (see loadGek).
      if (s.raw) root.scale.z *= -1
      else root.scale.x *= -1
    },
  })
  if (s.hidden) for (const [name, b] of rig.bones!) if (s.hidden(name)) b.group.visible = false
  const paint = s.paint && paintBones(rig.bones!, rig.material, s.paint)
  const m = finish(rig)
  const holder = new Group()
  holder.add(m.object)
  return {
    ...m,
    still: m.still && !paint?.cycles,
    rig,
    object: (s.fit ?? !s.raw) ? fitObject(holder) : holder,
    get state() {
      return m.state
    },
    tick(ms) {
      m.tick(ms)
      paint?.tick(ms)
    },
    dispose() {
      m.dispose()
      paint?.dispose()
    },
  }
}

/** Several models as one (a pair of gloves, the mirrored copy of a shoe). */
export function combineModels(models: LoadedModel[], raw: boolean): LoadedModel {
  if (models.length === 1 && raw) return models[0]!
  const first = models[0]!
  const object = new Group()
  for (const m of models) object.add(m.object)
  return {
    object: raw ? object : fitObject(object),
    files: [],
    still: models.every((m) => m.still),
    frames: Math.max(...models.map((m) => m.frames)),
    states: first.states,
    get state() {
      return first.state
    },
    setState: (s) => models.forEach((m) => m.setState(s)),
    tick: (ms) => models.forEach((m) => m.tick(ms)),
    dispose: () => models.forEach((m) => m.dispose()),
  }
}
