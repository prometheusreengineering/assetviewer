import { Box3, Group, Matrix4, Vector3, type Object3D } from 'three'
import type { Player } from '../../three/player'
import type { CosmeticItem, DownloadFile, LoadedModel } from '../types'
import type { EmoteDef, EmotesJson } from './catalog'
import { skinIsSlim } from '../../skin'
import { emoteEffects, emoteTimeline, findAction, newPlayer, wornEffects, type Effects, type Morph } from './emotes'

type HashOf = (rel: string) => string

// Bedrock biped bones -> bones of the emote player armature.
const BIPED: Record<string, string> = {
  Head: 'head',
  Body: 'low_body',
  RightArm: 'right_arm',
  LeftArm: 'left_arm',
  RightLeg: 'right_leg',
  LeftLeg: 'left_leg',
  RightItem: 'right_arm',
  LeftItem: 'left_arm',
}
// Dawn (GeckoLib) anchor bones -> the same armature bones.
const ANCHOR: Record<string, string> = {
  head: 'head',
  body: 'low_body',
  rightarm: 'right_arm',
  leftarm: 'left_arm',
  rightleg: 'right_leg',
  leftleg: 'left_leg',
}
// Essential models hang their parts off a `root` bone with plain names.
const ESSENTIAL: Record<string, string> = {
  head: 'head',
  body: 'low_body',
  cape: 'low_body',
  arm_right: 'right_arm',
  arm_left: 'left_arm',
  leg_right: 'right_leg',
  leg_left: 'left_leg',
}
const OTHER_SIDE: Record<string, string> = { right_arm: 'left_arm', left_arm: 'right_arm', right_leg: 'left_leg', left_leg: 'right_leg' }
/** Older OBJ models (legacy hats/bodywear) are placed around these points (blocks). */
const HEAD_CENTER = 1.75
export const NECK = 1.5
const CHEST_CENTER = 1.125
const CHEST_FRONT = 0.135
const HEAD_TOP = 0.25
/** Head OBJs whose center isn't the head center: the face mask covers nose and mouth, the bandanna sits on the forehead. */
const HEAD_Y: Record<string, number> = { mask: 1.62, bandanna: 1.875, facebandanna: 1.6 }

/**
 * The emote body includes the skin's outer layer (head 8.8 px, limbs 4.4 px: 1.1x the base parts), while
 * cosmetics are modelled around the base 8/4 px parts, so the second layer poked through hats, suits and
 * glasses. Worn parts are scaled up around their part's center (rest pose, player space, blocks) to clear it.
 */
export const WORN_SCALE = 1.125
export const PART_CENTER: Record<string, [number, number, number]> = {
  head: [0, 28 / 16, 0],
  low_body: [0, 18 / 16, 0],
  right_arm: [-6 / 16, 18 / 16, 0],
  left_arm: [6 / 16, 18 / 16, 0],
  right_leg: [-2 / 16, 6 / 16, 0],
  left_leg: [2 / 16, 6 / 16, 0],
}
export function grow(part: string): Matrix4 {
  const c = PART_CENTER[part]
  if (!c) return new Matrix4()
  return new Matrix4().makeTranslation(...c).multiply(new Matrix4().makeScale(WORN_SCALE, WORN_SCALE, WORN_SCALE)).multiply(new Matrix4().makeTranslation(-c[0], -c[1], -c[2]))
}

const _a = new Vector3()
const _b = new Vector3()

/**
 * Re-parents `obj` under a player bone without changing its local transform (cosmetic animations write
 * it): a fixed holder reproduces the rest-pose transform of its old parent relative to the bone, optionally
 * grown around the part (see WORN_SCALE). `parentWorld` is the parent's rest transform from before any
 * socketing, so nested biped bones aren't grown twice.
 */
export function socket(bone: Object3D, obj: Object3D, part?: string, parentWorld = obj.parent!.matrixWorld.clone()) {
  const holder = new Group()
  holder.matrixAutoUpdate = false
  holder.matrix.copy(bone.matrixWorld).invert().multiply(part ? grow(part) : new Matrix4()).multiply(parentWorld)
  bone.add(holder)
  holder.add(obj)
  holder.updateMatrixWorld(true)
}

/** What dressing needs to know about a worn item (Lunar catalog entries and Dawn entries both fit). */
export interface Wearable {
  kind: string
  item: CosmeticItem
  /** Particle effect worn with it. */
  morph?: Morph
}

/** Adds a raw (player-space) cosmetic to the player so its biped parts follow the player's bones. */
function attach(player: Player, scene: Group, object: Object3D, entry: Wearable) {
  const bone = (name: string) => player.skel.bones.get(name)!
  scene.add(object)
  if (entry.kind === 'obj') {
    const body = !!object.userData.objBody
    // Player-space OBJs are already in place; the older ones are centered on the head (or hang from the neck).
    if (object.userData.objSpace === 'local') {
      const folder = object.userData.objFolder as string
      // Bandanna tails are modelled on the side: turn them to the back of the head.
      if (folder === 'bandanna') object.rotation.y = -Math.PI / 2
      object.updateMatrixWorld(true)
      const box = new Box3().setFromObject(object)
      const flat = box.max.z - box.min.z < 0.1
      if (HEAD_Y[folder] !== undefined) object.position.y = HEAD_Y[folder]!
      else if (!body) {
        // Hats drawn entirely above the head center sit on top of the head.
        object.position.y = HEAD_CENTER + (box.min.y > -0.05 ? HEAD_TOP - box.min.y : 0)
      } else if (box.max.y < 0.05) object.position.y = NECK // necklaces and ties hang from the neck
      else if (flat && box.max.y - box.min.y < 0.2) object.position.y = NECK - box.max.y - 0.03 // bow ties: just under the neck
      else object.position.y = CHEST_CENTER
      // Flat bodywear is drawn at z=0 (inside the torso): move it onto the chest.
      if (body && flat) object.position.z = CHEST_FRONT - box.min.z
    }
    // Legacy glasses put the lenses at 26.75-29 px, above most skins' eyes (rows 4-5 of the face).
    if (entry.item.category === 'glasses') object.position.y -= 1 / 16
    scene.updateMatrixWorld(true)
    const part = body ? 'low_body' : 'head'
    socket(bone(part), object, part)
    return
  }
  scene.updateMatrixWorld(true)
  const matches: [Object3D, string, Matrix4][] = []
  object.traverse((o) => {
    // armorX bones normally sit under bipedX; some models reference one they don't define (a sword under
    // "armorRightArm"), which leaves the bone at the root.
    const m = /^biped(Head|Body|RightArm|LeftArm|RightLeg|LeftLeg|RightItem|LeftItem)/.exec(o.name) ?? /^(?:biped|armor)(Head|Body|RightArm|LeftArm|RightLeg|LeftLeg)/.exec(o.userData.missingParent ?? '')
    const a = m ? undefined : /^anchor_(head|body|rightarm|leftarm|rightleg|leftleg)$/i.exec(o.name)
    const e = m || a || entry.kind !== 'essential' || o.parent?.name !== 'root' ? undefined : ESSENTIAL[o.name]
    if (!m && !a && !e) return
    let target = m ? BIPED[m[1]!]! : a ? ANCHOR[a[1]!.toLowerCase()]! : e!
    // Some models mirror their left/right pivots; follow the limb on the same side.
    const other = OTHER_SIDE[target]
    if (other) {
      const x = o.getWorldPosition(_a).x
      if (Math.abs(x) > 0.01 && Math.sign(x) !== Math.sign(bone(target).getWorldPosition(_b).x)) target = other
    }
    matches.push([o, target, o.parent!.matrixWorld.clone()])
  })
  for (const [o, target, parentWorld] of matches) socket(bone(target), o, o.userData.ownSize ? undefined : target, parentWorld)
  if (matches.length) return
  // No biped bones: the model is in player space and follows the bone named by the gek.
  const attached = object.userData.attachedBone as string | undefined
  // Held items with a known transform (three/held.ts) are placed by it, in rest pose, then follow the arm.
  const held = object.userData.held as { hand: 'left' | 'right'; matrix: Matrix4 } | undefined
  if (held) {
    // `matrix` maps the rig's raw space (file px scaled by 1, 1, -1 over 16) to the player; the object may be
    // that scaled root itself (Lunar) or a group of them (Dawn), so it applies on top of its own transform.
    object.updateMatrix()
    object.matrixAutoUpdate = false
    object.matrix.premultiply(held.matrix)
    scene.updateMatrixWorld(true)
    socket(bone(held.hand === 'left' ? 'left_arm' : 'right_arm'), object)
  } else if (attached === 'RIGHT_ARM') {
    // Held items are modelled around the origin: put it in the right hand, pointing forward.
    object.position.set(-0.375, 0.7, 0.1)
    object.rotation.x = -Math.PI / 2
    scene.updateMatrixWorld(true)
    socket(bone('right_arm'), object)
  } else if (attached === 'LEFT_HAND') {
    // Shields modelled in player space (already beside the left arm) just follow the arm.
    scene.updateMatrixWorld(true)
    socket(bone('left_arm'), object)
  } else if (attached === 'HEAD') socket(bone('head'), object, 'head')
  else if (attached === 'SHOULDER') socket(bone('low_body'), object)
}

export async function dressPlayer<E extends Wearable>(
  entries: E[],
  emote: EmoteDef | undefined,
  data: EmotesJson | undefined,
  hashOf: HashOf,
  loadRaw: (e: E, slim: boolean) => Promise<LoadedModel>,
): Promise<LoadedModel> {
  const [player, models, found] = await Promise.all([
    newPlayer(hashOf),
    // Cosmetics with slim-arm models wear those on a slim-skinned player.
    skinIsSlim().then((slim) => Promise.all(entries.map((e) => loadRaw(e, slim).catch((err) => (console.warn(e.item.name, err), undefined))))),
    emote && data ? findAction('emote_' + emote.name, data, hashOf) : undefined,
  ])
  const scene = new Group()
  scene.add(player.object)
  player.pose(undefined, 0)
  models.forEach((m, i) => m && attach(player, scene, m.object, entries[i]!))
  player.hideParts(models.flatMap((m) => (m?.object.userData.hideParts as string[] | undefined) ?? []))
  // Essential skin masks: skin pixels under worn cosmetics are hidden.
  const masks = models.map((m) => m?.object.userData.skinMask as ImageBitmap | undefined).filter((b): b is ImageBitmap => !!b)
  if (masks.length) await player.maskSkin(masks).catch((err) => console.warn('skin mask', err))
  // A fixed frame (not fitObject) so the player keeps its size as items change (room above for hats),
  // turned to face the camera (models face +z, the camera looks from -z).
  const object = new Group()
  object.add(scene)
  scene.scale.setScalar(0.68)
  scene.position.y = -0.78
  scene.rotation.y = Math.PI
  const action = found?.action
  const ticks = emote ? Math.max(emote.duration, action?.length ?? 0) || 1 : 0
  const effects = emote ? await emoteEffects(emote, hashOf, player, ticks) : undefined
  if (effects) player.object.add(effects.object)
  const worn = (
    await Promise.all(entries.map((e, i) => (models[i] && e.morph ? wornEffects(e.morph, hashOf, player).catch(() => undefined) : undefined)))
  ).filter((x): x is Effects => !!x)
  for (const x of worn) player.object.add(x.object)
  const anim = emote
    ? emoteTimeline(ticks, !!emote.looping, (t) => {
        player.pose(action, t)
        if (effects) {
          player.object.updateMatrixWorld(true)
          effects.update(t)
        }
      })
    : undefined
  const loaded = models.filter((m): m is LoadedModel => !!m)
  const single = loaded.length === 1 ? loaded[0] : undefined
  const files: DownloadFile[] = loaded.flatMap((m) => m.files)
  return {
    object,
    files,
    frames: 1,
    // A single cosmetic keeps its own animation states (e.g. wings: elytra).
    states: single?.states ?? [],
    get state() {
      return single?.state ?? ''
    },
    setState: (s) => single?.setState(s),
    timeline: anim?.timeline,
    tick(ms) {
      anim?.tick(ms)
      for (const m of loaded) m.tick(ms)
      if (!worn.length) return
      player.object.updateMatrixWorld(true)
      for (const x of worn) x.update(ms / 50)
    },
    dispose() {
      for (const m of loaded) m.dispose()
      effects?.dispose()
      for (const x of worn) x.dispose()
      player.dispose()
    },
  }
}
