import { keepMask } from './alphaMask'
import type { DecodeAnswer, DecodeJob } from './decode.worker'
import { decodeFrames as decodeHere, type DecodedImage } from './frameDecoder'
import { parseObj as parseHere, type ObjPart } from './objParser'

export { atlasLayout, mimeOf, type AtlasPlan, type DecodedImage } from './frameDecoder'

interface Helper {
  worker: Worker
  jobs: Map<number, { job: DecodeJob; resolve: (d: DecodeAnswer) => void; reject: (e: Error) => void }>
}

const SIZE = Math.max(1, Math.min(3, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1))
const pool: Helper[] = []
let count = 0
/** Without workers (or when they can't start) the page decodes by itself. */
let off = typeof Worker === 'undefined'

const inPage = async ({ n, buf, obj, frames }: DecodeJob): Promise<DecodeAnswer> =>
  obj ? { n, parts: parseHere(new TextDecoder().decode(buf)) } : { n, image: await decodeHere(buf, frames?.mime ?? '', frames?.maxSide, !frames) }

function start(): Helper {
  const worker = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' })
  const helper: Helper = { worker, jobs: new Map() }
  worker.onmessage = ({ data }: MessageEvent<DecodeAnswer>) => {
    const waiting = helper.jobs.get(data.n)
    helper.jobs.delete(data.n)
    if (!waiting) return
    if (data.error !== undefined) return waiting.reject(new Error(data.error))
    if (data.image) keepMask(data.image.bitmap, data.mask ?? null)
    waiting.resolve(data)
  }
  worker.onerror = () => {
    off = true
    worker.terminate()
    for (const { job, resolve, reject } of helper.jobs.values()) inPage(job).then(resolve, reject)
    helper.jobs.clear()
  }
  return helper
}

function run(what: Omit<DecodeJob, 'n'>): Promise<DecodeAnswer> {
  const job: DecodeJob = { n: count++, ...what }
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
export const decodeFrames = async (buf: ArrayBuffer, mime: string, maxSide?: number): Promise<DecodedImage> => (await run({ buf, frames: { mime, maxSide } })).image!

/** Decodes an image as it is (frames stacked in the picture stay stacked). */
export const decodeImage = async (buf: ArrayBuffer): Promise<ImageBitmap> => (await run({ buf })).image!.bitmap

/** Parses an OBJ model where the images are decoded. */
export const parseObj = async (buf: ArrayBuffer): Promise<ObjPart[]> => (await run({ buf, obj: true })).parts!
