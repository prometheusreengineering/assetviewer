// Decodes textures and parses OBJ models off the main thread: packing up to 60 frames into an atlas and reading back its
// alpha channel take tens of ms per texture, and a detailed model about as much.
import { readMask, type AlphaMask } from './alphaMask'
import { decodeFrames, type DecodedImage } from './frameDecoder'
import { parseObj, type ObjPart } from './objParser'

export interface DecodeJob {
  n: number
  buf: ArrayBuffer
  /** It is an OBJ model, not an image. */
  obj?: boolean
  /** An animated image to pack into an atlas; otherwise it is decoded as it is. */
  frames?: { mime: string; maxSide?: number }
}
export interface DecodeAnswer {
  n: number
  image?: DecodedImage
  parts?: ObjPart[]
  mask?: AlphaMask | null
  error?: string
}

const post = self.postMessage.bind(self) as (answer: DecodeAnswer, transfer?: Transferable[]) => void

self.onmessage = async ({ data: { n, buf, obj, frames } }: MessageEvent<DecodeJob>) => {
  try {
    if (obj) {
      const parts = parseObj(new TextDecoder().decode(buf))
      return post({ n, parts }, parts.flatMap((p) => [p.position.buffer, p.normal.buffer, ...(p.uv ? [p.uv.buffer] : [])]))
    }
    const image = await decodeFrames(buf, frames?.mime ?? '', frames?.maxSide, !frames)
    const mask = readMask(image.bitmap)
    post({ n, image, mask }, [image.bitmap, ...(mask ? [mask.alpha.buffer] : [])])
  } catch (e) {
    post({ n, error: e instanceof Error ? e.message : String(e) })
  }
}
