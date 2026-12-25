/** An image's alpha channel, at most 512 px a side. */
export interface AlphaMask {
  w: number
  h: number
  alpha: Uint8Array<ArrayBuffer>
}

type Pixels = ImageBitmap | OffscreenCanvas | HTMLCanvasElement

/** Reads the alpha channel (slow: a few ms), or null where pixels can't be read (Node, tests). */
export function readMask(img: { width: number; height: number }): AlphaMask | null {
  try {
    const k = Math.min(1, 512 / Math.max(img.width, img.height))
    const w = Math.max(1, Math.round(img.width * k))
    const h = Math.max(1, Math.round(img.height * k))
    const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })
    if (!g || typeof g.getImageData !== 'function') return null
    g.drawImage(img as Pixels, 0, 0, w, h)
    const { data } = g.getImageData(0, 0, w, h)
    const alpha = new Uint8Array(w * h)
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3]!
    return { w, h, alpha }
  } catch {
    return null
  }
}

const masks = new WeakMap<object, AlphaMask | null>()
/** Keeps a mask that came with its image from the decoding worker. */
export const keepMask = (img: object, mask: AlphaMask | null) => void masks.set(img, mask)

export function maskOf(img: { width?: number; height?: number } | undefined): AlphaMask | null {
  if (!img?.width || !img.height) return null
  let mask = masks.get(img)
  if (mask === undefined) masks.set(img, (mask = readMask(img as { width: number; height: number })))
  return mask
}
