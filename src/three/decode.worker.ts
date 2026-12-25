// Decodes textures off the main thread: packing up to 60 frames into an atlas and reading back its alpha channel
// take tens of ms per texture.
import { readMask, type AlphaMask } from './alphaMask'
import { decodeFrames, type DecodedImage } from './frameDecoder'

export interface DecodeJob {
  n: number
  buf: ArrayBuffer
  /** An animated image to pack into an atlas; otherwise it is decoded as it is. */
  frames?: { mime: string; maxSide?: number }
}
export interface DecodeAnswer {
  n: number
  image?: DecodedImage
  mask?: AlphaMask | null
  error?: string
}

const post = self.postMessage.bind(self) as (answer: DecodeAnswer, transfer?: Transferable[]) => void

self.onmessage = async ({ data: { n, buf, frames } }: MessageEvent<DecodeJob>) => {
  try {
    const image = await decodeFrames(buf, frames?.mime ?? '', frames?.maxSide, !frames)
    const mask = readMask(image.bitmap)
    post({ n, image, mask }, [image.bitmap, ...(mask ? [mask.alpha.buffer] : [])])
  } catch (e) {
    post({ n, error: e instanceof Error ? e.message : String(e) })
  }
}
