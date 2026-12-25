/**
 * Where a texture's animation frames sit: a grid of `cols` x `rows` cells filled row by row from the top
 * (a vertical strip is cols = 1), shown until the cumulative times `ends` (ms).
 */
export interface FrameLayout {
  cols: number
  rows: number
  count: number
  ends: number[]
}

export const singleFrame = (): FrameLayout => ({ cols: 1, rows: 1, count: 1, ends: [Infinity] })
/** `count` stacked frames of equal length (Lunar's mcmeta strips). */
export const stackedFrames = (count: number, frameMs: number): FrameLayout => ({ cols: 1, rows: count, count, ends: Array.from({ length: count }, (_, i) => (i + 1) * frameMs) })
