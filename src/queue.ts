/**
 * Runs async tasks with a concurrency cap so a big grid does not flood the network. When a place frees up, the
 * waiting task with the lowest `priority()` at that moment goes next (first come first served without one).
 */
export function createQueue(limit: number) {
  let active = 0
  const waiting: { start: () => void; priority?: () => number }[] = []
  const next = () => {
    active--
    if (!waiting.length) return
    let best = 0
    let bestP = Infinity
    waiting.forEach((w, i) => {
      const p = w.priority?.() ?? 0
      if (p < bestP) [best, bestP] = [i, p]
    })
    waiting.splice(best, 1)[0]!.start()
  }
  return async function run<T>(task: () => Promise<T>, priority?: () => number): Promise<T> {
    if (active >= limit) await new Promise<void>((start) => waiting.push({ start, priority }))
    active++
    try {
      return await task()
    } finally {
      next()
    }
  }
}
