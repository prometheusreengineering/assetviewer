import { ref, watch } from 'vue'

// Player skin used by emotes and the player previews: Steve's, or that of a Minecraft username, both from mc-heads.net
// (CORS *). Without it a plain stand-in is drawn here.
const KEY = 'assetviewer.skin'
/** Mojang's own account with the classic skin (the player called Steve wears something else). */
const STEVE = 'MHF_Steve'
let saved = ''
try {
  saved = localStorage.getItem(KEY) ?? ''
} catch {}
export const skinName = ref(saved)
watch(skinName, (v) => {
  try {
    localStorage.setItem(KEY, v)
  } catch {}
})

// Details panel preferences, kept while browsing.
export const showOnPlayer = ref(false)
export const playerEmoteId = ref<string | null>(null)
/** Emotes in the details panel are played wearing the outfit. */
export const emoteInOutfit = ref(false)

type Rect = [number, number, number, number]
function fill(g: OffscreenCanvasRenderingContext2D, color: string, ...rects: Rect[]) {
  g.fillStyle = color
  for (const r of rects) g.fillRect(...r)
}

/** A plain 64x64 skin in the standard layout: skin tone, hair, eyes, shirt, trousers, shoes. */
function placeholder(): OffscreenCanvas {
  const c = new OffscreenCanvas(64, 64)
  const g = c.getContext('2d')!
  const skin = '#c69c7b'
  const hair = '#3b2a1e'
  const shirt = '#2f8f8a'
  const pants = '#3a4a8c'
  const shoes = '#555'
  // head (base layer)
  fill(g, skin, [0, 8, 32, 8], [8, 0, 16, 8])
  fill(g, hair, [8, 0, 8, 8], [0, 8, 32, 2], [24, 8, 8, 8], [16, 0, 8, 8])
  fill(g, '#fff', [9, 12, 2, 1], [13, 12, 2, 1])
  fill(g, '#3b5fa8', [10, 12, 1, 1], [13, 12, 1, 1])
  fill(g, '#8a5a44', [11, 14, 2, 1])
  // body, arms (right at 40,16; left at 32,48), legs (right at 0,16; left at 16,48)
  fill(g, shirt, [16, 16, 24, 16], [40, 16, 16, 16], [32, 48, 16, 16])
  fill(g, skin, [40, 26, 16, 6], [44, 16, 4, 4], [32, 58, 16, 6], [36, 48, 4, 4])
  fill(g, pants, [0, 16, 16, 16], [16, 48, 16, 16])
  fill(g, shoes, [0, 29, 16, 3], [16, 61, 16, 3], [8, 16, 4, 4], [24, 48, 4, 4])
  return c
}

/**
 * Slim (Alex) skins have 3 px arms, which leaves the 4th column of the right arm's front and back unused
 * (x 54-55, y 20-31 in the 64x64 layout): transparent there means slim.
 */
export function isSlimSkin(bitmap: ImageBitmap): boolean {
  if (bitmap.width !== 64 || bitmap.height < 64) return false
  try {
    const g = new OffscreenCanvas(64, 64).getContext('2d', { willReadFrequently: true })
    if (!g || typeof g.getImageData !== 'function') return false
    g.drawImage(bitmap, 0, 0)
    const d = g.getImageData(54, 20, 2, 12).data
    for (let i = 3; i < d.length; i += 4) if (d[i]! > 0) return false
    return true
  } catch {
    return false
  }
}

/** Whether the current player skin is slim (cached with the skin). */
export async function skinIsSlim(name = skinName.value.trim()): Promise<boolean> {
  return isSlimSkin(await skinBitmap(name))
}

const cache = new Map<string, Promise<ImageBitmap>>()

/** Only the base layer of a 64x64 skin: Steve has none on top, but that account's has stray pixels there. */
function baseLayer(img: ImageBitmap): OffscreenCanvas {
  const c = new OffscreenCanvas(64, 64)
  const g = c.getContext('2d')!
  for (const [x, y, w, h] of [[0, 0, 32, 16], [0, 16, 56, 16], [16, 48, 32, 16]] as Rect[]) g.drawImage(img, x, y, w, h, x, y, w, h)
  return c
}

/** The skin bitmap for `name` (Steve if empty, the stand-in if the lookup fails); legacy 64x32 skins are expanded. */
export function skinBitmap(name = skinName.value.trim()): Promise<ImageBitmap> {
  let p = cache.get(name)
  if (!p) {
    p = (async () => {
      try {
        const res = await fetch(`https://mc-heads.net/skin/${encodeURIComponent(name || STEVE)}`, { signal: AbortSignal.timeout(15_000) })
        if (!res.ok) throw new Error(String(res.status))
        const img = await createImageBitmap(await res.blob())
        if (img.height >= 64) return name ? img : createImageBitmap(baseLayer(img))
        // Old 64x32 skins: the left limbs reuse the right ones.
        const c = new OffscreenCanvas(64, 64)
        const g = c.getContext('2d')!
        g.drawImage(img, 0, 0)
        g.drawImage(img, 0, 16, 16, 16, 16, 48, 16, 16)
        g.drawImage(img, 40, 16, 16, 16, 32, 48, 16, 16)
        return createImageBitmap(c)
      } catch (e) {
        console.warn('skin lookup failed', name || STEVE, e)
        cache.delete(name)
        return createImageBitmap(placeholder())
      }
    })()
    cache.set(name, p)
  }
  return p
}
