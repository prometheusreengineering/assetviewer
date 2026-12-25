import { keepMask } from './alphaMask'
import type { DecodeAnswer, DecodeJob } from './decode.worker'
import { decodeFrames as decodeHere, type DecodedImage } from './frameDecoder'

export { atlasLayout, mimeOf, type AtlasPlan, type DecodedImage } from './frameDecoder'

interface Helper {
  worker: Worker
  jobs: Map<number, { job: DecodeJob; resolve: (d: DecodedImage) => void; reject: (e: Error) => void }>
}

const SIZE = Math.max(1, Math.min(3, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1))
const pool: Helper[] = []
let count = 0
/** Without workers (or when they can't start) the page decodes by itself. */
let off = typeof Worker === 'undefined'

const inPage = ({ buf, frames }: DecodeJob) => decodeHere(buf, frames?.mime ?? '', frames?.maxSide, !frames)

function start(): Helper {
  const worker = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' })
  const helper: Helper = { worker, jobs: new Map() }
  worker.onmessage = ({ data }: MessageEvent<DecodeAnswer>) => {
    const waiting = helper.jobs.get(data.n)
    helper.jobs.delete(data.n)
    if (!waiting) return
    if (!data.image) return waiting.reject(new Error(data.error))
    keepMask(data.image.bitmap, data.mask ?? null)
    waiting.resolve(data.image)
  }
  worker.onerror = () => {
    off = true
    worker.terminate()
    for (const { job, resolve, reject } of helper.jobs.values()) inPage(job).then(resolve, reject)
    helper.jobs.clear()
  }
  return helper
}

function run(buf: ArrayBuffer, frames?: DecodeJob['frames']): Promise<DecodedImage> {
  const job: DecodeJob = { n: count++, buf, frames }
  let helper: Helper | undefined
  if (!off) {
    try {
      helper = pool.find((h) => !h.jobs.size)
      if (!helper && pool.length < SIZE) pool.push((helper = start()))
      helper ??= pool.reduce((a, b) => (b.jobs.size < a.jobs.size ? b : a))
    } catch {
      off = true
    }
  }
  if (!helper) return inPage(job)
  const { jobs, worker } = helper
  return new Promise((resolve, reject) => {
    jobs.set(job.n, { job, resolve, reject })
    // Copied, not handed over: the caller keeps the file for downloads.
    worker.postMessage(job)
  })
}

/**
 * Decodes an animated WebP/AVIF/GIF into a grid atlas with per-frame timing (WebCodecs ImageDecoder).
 * Without ImageDecoder, or for a still image, it is the first frame.
 */
export const decodeFrames = (buf: ArrayBuffer, mime: string, maxSide?: number) => run(buf, { mime, maxSide })

/** Decodes an image as it is (frames stacked in the picture stay stacked). */
export const decodeImage = async (buf: ArrayBuffer): Promise<ImageBitmap> => (await run(buf)).bitmap
