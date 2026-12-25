// A made-up set of Badlion Client asset jars: one entry of each kind, nothing of the real catalog.
import { strToU8, zipSync } from 'fflate'
import { png } from './images'

const DIR = 'assets/minecraft/blc/textures/cosmetics/'

/** A box as an OBJ file (with a stray line element, as some exporters leave). */
export function objBox(min: number[], max: number[]): string {
  const v: string[] = []
  for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) v.push(`v ${x ? max[0] : min[0]} ${y ? max[1] : min[1]} ${z ? max[2] : min[2]}`)
  const quads = [[1, 2, 4, 3], [5, 7, 8, 6], [1, 5, 6, 2], [3, 4, 8, 7], [1, 3, 7, 5], [2, 6, 8, 4]]
  return ['o box', ...v, 'vt 0 0', 'vt 1 0', 'vt 1 0.25', 'vt 0 0.25', ...quads.map((q) => `f ${q.map((i, k) => `${i}/${k + 1}`).join(' ')}`), 'l 1 2'].join('\n')
}

/** Two joints, `Body` and `Prop` 2 units above it (z up in the file), each holding one triangle. */
export const MD5_MESH = `MD5Version 10
numJoints 2
numMeshes 1
joints {
	"Body" -1 ( 0 0 0 ) ( 0 0 0 )		//
	"Prop 2" 0 ( 0 0 2 ) ( 0 0 0 )		// Body
}
mesh {
	shader "x"
	numverts 6
	vert 0 ( 0 0 ) 0 1
	vert 1 ( 1 0 ) 1 1
	vert 2 ( 0 1 ) 2 1
	vert 3 ( 0 0 ) 3 1
	vert 4 ( 1 0 ) 4 1
	vert 5 ( 0 1 ) 5 1
	numtris 2
	tri 0 0 1 2
	tri 1 3 4 5
	numweights 6
	weight 0 0 1 ( 0 0 0 )
	weight 1 0 1 ( 1 0 0 )
	weight 2 0 1 ( 0 0 1 )
	weight 3 1 1 ( 0 0 0 )
	weight 4 1 1 ( 1 0 0 )
	weight 5 1 1 ( 0 0 1 )
}
`
/** `Prop 2` at these heights above the body, one per frame, 10 frames a second. */
export const md5Anim = (heights: number[]) => `MD5Version 10
numFrames ${heights.length}
numJoints 2
frameRate 10
hierarchy {
	"Body" -1 0 0	//
	"Prop 2" 0 4 0	// Body
}
baseframe {
	( 0 0 0 ) ( 0 0 0 )\r	( 0 0 2 ) ( 0 0 0 )
}
${heights.map((h, i) => `frame ${i} {\n	${h}\n}`).join('\n')}
`

export const REGISTRY = {
  HAT: [
    { cosmeticId: 1, name: 'Test Hat', modelName: 'test_hat', allowChroma: true },
    { cosmeticId: 2, name: 'Lost Hat', modelName: 'gone' },
  ],
  CAPE: [{ cosmeticId: 1, name: 'Test Cloak' }, { cosmeticId: 2, name: 'Test Heavy Cloak', modelName: 'heavy' }],
  WINGS: [{ cosmeticId: 1, name: 'Test Wings', modelName: 'test_wings' }, { cosmeticId: 2, name: 'Test Dragon' }],
  SWORD: [{ cosmeticId: 1, name: 'Test Sword', modelName: 'test_sword' }],
  SHIELD: [{ cosmeticId: 1, name: 'Sample Shield', modelName: 'test_shield' }],
  BOOTS: [{ cosmeticId: 1, name: 'Test Boots', modelName: 'test_boots' }],
  BACK: [{ cosmeticId: 1, name: 'Test Pack', modelName: 'test_pack' }],
  PET: [{ cosmeticId: 1, name: 'Test Pet', modelName: 'test_pet' }],
  SPRAY: [{ cosmeticId: 1, name: 'Test Spray' }],
  AURA: [{ cosmeticId: 1, name: 'Test Aura' }],
  NEW_KIND: [{ cosmeticId: 1, name: '' }],
}
const MODELS = {
  HAT: { test_hat: { modelName: 'test_hat', scale: 0.0625, subModels: [{ modelName: 'test_hat_top', scale: 0.0625 }] } },
  WINGS: { test_wings: { modelName: 'test_wings', scale: 0 } },
  CAPE: { heavy: { modelName: 'heavy', md5format: true } },
  SHIELD: { test_shield: { modelName: 'test_shield', sizingData: { scale: 1, offsetY: 0.4 }, shieldModelData: { inverted: true } } },
  BACK: { test_pack: { modelName: 'test_pack', scale: -0.0125, translation: { x: 0, y: -0.95, z: 0.1 } } },
  PET: { test_pet: { modelName: 'test_pet', md5format: true } },
}

/** Two jars, as the client splits its files. `texture(w, h)` makes the pictures (a real one in a browser). */
export function badlionJars(texture: (w: number, h: number) => Uint8Array = png): Record<string, Uint8Array> {
  const at = (files: Record<string, string | Uint8Array>) => Object.fromEntries(Object.entries(files).map(([p, b]) => [DIR + p, typeof b === 'string' ? strToU8(b) : b]))
  const first = {
    'assets/minecraft/blc/cosmetics/cosmetics.json': strToU8(JSON.stringify({ registeredCosmetics: REGISTRY })),
    'assets/minecraft/blc/cosmetics/models.json': strToU8(JSON.stringify({ modelData: MODELS })),
    'assets/minecraft/other/secret.json': strToU8('{}'),
    ...at({
      'hat/hat_1.avif': texture(16, 16),
      'hat/hat_1-1.avif': texture(16, 16),
      'hat/hat_2.avif': texture(16, 16),
      'hat/models/test_hat.obj': objBox([-4, 8, -4], [4, 10, 4]),
      'hat/models/test_hat/test_hat_top.obj': objBox([-2, 10, -2], [2, 14, 2]),
      'cloak/cloak_1.avif': texture(22, 23),
      'elytra/elytra_1.avif': texture(24, 22),
      'cloak/2/cloak_2.avif': texture(16, 16),
      'cloak/models/heavy/heavy.md5mesh': MD5_MESH,
      'cloak/models/heavy/rect.md5anim': md5Anim([2, 9]),
      'cloak/models/heavy/curved.md5anim': md5Anim([2, 5]),
      'cloak/models/heavy/dynamic.md5anim': md5Anim([2, 4, 2]),
    }),
  }
  const second = at({
    'wing/1/wing_1.avif': texture(16, 16),
    'wing/wing_2.avif': texture(256, 256),
    'wing/models/test_wings.obj': objBox([-10, -5, -0.5], [0, 5, 0.5]),
    'sword/1/diamond.avif': texture(16, 16),
    'sword/1/iron.avif': texture(16, 16),
    'sword/1/gui/diamond.avif': texture(16, 16),
    'sword/models/test_sword.obj': objBox([-0.1, -1.5, -0.2], [0.1, 2, 0.2]),
    'shield/shield_1.avif': texture(16, 16),
    'shield/models/test_shield.obj': objBox([-4, -4, -0.5], [4, 4, 0.2]),
    'boots/boots_1.avif': texture(16, 16),
    'boots/models/test_boots.obj': objBox([-2, 0, -2], [2, 6, 3]),
    'back/back_1.avif': texture(16, 16),
    'back/models/test_pack.obj': objBox([-6, 10, -8], [6, 25, 3]),
    'pet/pet_1.avif': texture(16, 16),
    'pet/models/test_pet/test_pet.md5mesh': MD5_MESH,
    'pet/models/test_pet/shoulder.md5anim': md5Anim([500_000, 500_000]),
    'pet/models/test_pet/air.md5anim': md5Anim([3, 5]),
    'spray/spray_1.avif': texture(32, 32),
  })
  // One stored, one deflated: the real ones hold both.
  return { 'data0.jar': zipSync(first, { level: 6 }), 'data1.jar': zipSync(second, { level: 0, comment: 'made up' }) }
}

/** As an <input webkitdirectory> pick gives them. */
export function pickedFolder(folder: string, files: Record<string, Uint8Array | string>): File[] {
  return Object.entries(files).map(([path, body]) => {
    const f = new File([typeof body === 'string' ? body : (body.slice().buffer as ArrayBuffer)], path.split('/').pop()!)
    Object.defineProperty(f, 'webkitRelativePath', { value: `${folder}/${path}` })
    return f
  })
}
