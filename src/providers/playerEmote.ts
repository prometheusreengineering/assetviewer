// Emotes of clients that animate the vanilla player's own parts (Laby Client, PolyPlus): the viewer's skin on
// Bedrock cubes, posed by a Bedrock animation, with an optional prop model animated from the same file.
import { Box3, Group, Vector3, type Material, type Matrix4, type Mesh, type Object3D } from 'three'
import { isSlimSkin, skinBitmap } from '../skin'
import { AnimationPlayer, type AnimFile } from '../three/animation/bedrockAnim'
import { fitObject, visibleBox } from '../three/fit'
import { buildGeoRig, createMaterial, createTexture, type GeoBone, type GeoFile } from '../three/geoModel'
import { paintBones, type Paint } from '../three/paint'
import { buildRig, finish, type FrameLayout } from '../three/rig'
import { playerParts, sequencer } from './essential/emote'
import { socket } from './lunar/dress'
import { emoteTimeline } from './lunar/emotes'
import type { CosmeticItem, DownloadFile, LoadedModel } from './types'

export type PlayerPart = 'head' | 'body' | 'arm_right' | 'arm_left' | 'leg_right' | 'leg_left'

/** Where vanilla hinges each part (px, y up from the feet). */
const PIVOT: Record<PlayerPart, [number, number, number]> = {
  head: [0, 24, 0],
  body: [0, 24, 0],
  arm_right: [-5, 22, 0],
  arm_left: [5, 22, 0],
  leg_right: [-1.9, 12, 0],
  leg_left: [1.9, 12, 0],
}
/** Bones worn models hang from (Lunar's and Dawn's names, see lunar/dress.ts) -> player parts. */
const WORN: Record<string, PlayerPart> = { head: 'head', body: 'body', rightarm: 'arm_right', leftarm: 'arm_left', rightleg: 'leg_right', leftleg: 'leg_left' }
const WORN_BONE = /^(?:anchor_|biped)(head|body|rightarm|leftarm|rightleg|leftleg)$/i
const TICKS = 20
/** Props flying in from far away would make the player tiny: the frame ends this far from the feet (blocks). */
const REACH = new Box3(new Vector3(-2.2, -0.6, -2.2), new Vector3(2.2, 3.6, 2.2))

export interface PlayerEmoteSource {
  anim: AnimFile
  /** Animations played one after another. */
  sequence: string[]
  /** The animation's name for each player part. */
  names: Record<PlayerPart, string>
  /** A bone that moves the whole player (not the props), and where it turns (px). */
  whole?: { name: string; pivot: [number, number, number] }
  /** Parts that hang from another part instead of moving on their own. */
  parents?: Partial<Record<PlayerPart, PlayerPart>>
  props?: {
    geo: GeoFile
    texture: ImageBitmap
    layout: FrameLayout
    /** Height of the props' origin above the feet (px). */
    y: number
    /** Prop bones named like a player part hang from that part, rather than being animated like it. */
    follow?: boolean
    paint?: (bone: string) => Paint | undefined
  }
  files: DownloadFile[]
}

/** Raw models of what is worn during an emote; one that fails is left out, as when dressing a standing player. */
export async function loadWorn<E extends { item: CosmeticItem }>(worn: E[], load: (e: E) => Promise<LoadedModel>): Promise<LoadedModel[]> {
  const models = await Promise.all(worn.map((e) => load(e).catch((err) => (console.warn(e.item.name, err), undefined))))
  return models.filter((m) => !!m)
}

export async function buildPlayerEmote(src: PlayerEmoteSource, wear: (slim: boolean) => Promise<LoadedModel[]> = async () => []): Promise<LoadedModel> {
  const skin = await skinBitmap()
  const slim = isSlimSkin(skin)
  const worn = await wear(slim)

  const parts = playerParts(slim)
  const bones: GeoBone[] = src.whole ? [{ name: src.whole.name, pivot: src.whole.pivot }] : []
  for (const part of Object.keys(PIVOT) as PlayerPart[]) {
    const parent = src.parents?.[part]
    bones.push({ name: src.names[part], parent: parent ? src.names[parent] : src.whole?.name, pivot: PIVOT[part], cubes: parts[part] })
  }
  const skinMat = createMaterial(createTexture(skin))
  const player = buildGeoRig({ 'minecraft:geometry': [{ description: { texture_width: 64, texture_height: 64 }, bones }] }, skinMat, true)
  // Bedrock geometry is x-mirrored and faces -z, like every other Bedrock model here.
  player.root.scale.x *= -1
  const object = new Group()
  object.add(player.root)
  object.updateMatrixWorld(true)
  const boneOf = (part: PlayerPart) => player.bones.get(src.names[part])!.group

  // Worn models are z-mirrored, this rig is x-mirrored: a half turn lines them up (the player is still at rest).
  for (const m of worn) {
    // A cosmetic that repeats the skin's own boxes is drawn over them.
    m.object.traverse((o) => {
      const mat = (o as Mesh).material as Material | undefined
      if ((o as Mesh).isMesh && mat && 'polygonOffset' in mat) mat.polygonOffsetFactor = mat.polygonOffsetUnits = -1
    })
    const turn = new Group()
    turn.rotation.y = Math.PI
    turn.add(m.object)
    object.add(turn)
    object.updateMatrixWorld(true)
    const found: [Object3D, Object3D, Matrix4][] = []
    m.object.traverse((o) => {
      const part = WORN[WORN_BONE.exec(o.name)?.[1]?.toLowerCase() ?? '']
      if (part) found.push([o, boneOf(part), o.parent!.matrixWorld.clone()])
    })
    for (const [o, bone, parentWorld] of found) socket(bone, o, undefined, parentWorld)
  }

  const p = src.props
  let props: LoadedModel | undefined
  let propPlayer: AnimationPlayer | undefined
  let paint: ReturnType<typeof paintBones> | undefined
  if (p) {
    const rig = buildRig(p.geo, p.texture, p.layout, [], { raw: true, flipU: true, prep: (root) => (root.scale.x *= -1) })
    rig.object.position.y = p.y / 16
    object.add(rig.object)
    object.updateMatrixWorld(true)
    const own = new Map(rig.bones)
    if (p.follow) {
      for (const part of Object.keys(PIVOT) as PlayerPart[]) {
        const bone = own.get(src.names[part])
        if (!bone) continue
        own.delete(src.names[part])
        socket(boneOf(part), bone.group)
      }
    }
    paint = p.paint && paintBones(own, rig.material, p.paint)
    propPlayer = new AnimationPlayer(own, src.anim, new Map())
    props = finish(rig)
  }

  const body = new AnimationPlayer(player.bones, src.anim, new Map())
  const seq = src.sequence.filter((n) => body.states.includes(n))
  const { total, at } = sequencer(seq, (n) => body.lengthOf(n))
  const pose = (t: number) => {
    const [name, local] = at(t)
    body.poseAt(name, local)
    propPlayer?.poseAt(name, local)
  }

  // Framed for the whole emote: props often arrive, or grow, after the first frame.
  const frame = new Box3(new Vector3(-1.1, -0.2, -1.1), new Vector3(1.1, 2.6, 1.1))
  for (let i = 0; i < 8; i++) {
    pose((total * i) / 8)
    const seen = visibleBox(object).intersect(REACH)
    if (!seen.isEmpty()) frame.union(seen)
  }
  pose(0)
  const fitted = fitObject(object, 1.6, frame)
  const { timeline, tick } = emoteTimeline(total * TICKS, true, (ticks) => pose(ticks / TICKS))
  return {
    object: fitted,
    files: src.files,
    frames: 1,
    states: [],
    state: '',
    setState: () => {},
    timeline,
    tick(ms) {
      tick(ms)
      // Texture frames of the props; worn cosmetics keep their own animations.
      props?.tick(ms)
      paint?.tick(ms)
      for (const m of worn) m.tick(ms)
    },
    dispose() {
      for (const m of worn) m.dispose()
      props?.dispose()
      paint?.dispose()
      player.root.traverse((o) => (o as Mesh).geometry?.dispose())
      skinMat.map?.dispose()
      skinMat.dispose()
    },
  }
}
