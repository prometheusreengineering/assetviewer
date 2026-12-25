import type { LoadedModel } from './providers/types'

/** Models of cards that scrolled away, newest last, so scrolling back shows them at once. */
export class ModelCache {
  private kept = new Map<string, LoadedModel>()
  private limit: number
  private closed = false

  constructor(limit = 80) {
    this.limit = limit
  }

  take(id: string): LoadedModel | undefined {
    const m = this.kept.get(id)
    this.kept.delete(id)
    return m
  }

  keep(id: string, model: LoadedModel) {
    if (this.closed) return model.dispose()
    this.kept.get(id)?.dispose()
    this.kept.delete(id)
    this.kept.set(id, model)
    if (this.kept.size <= this.limit) return
    const [oldest, m] = this.kept.entries().next().value!
    this.kept.delete(oldest)
    m.dispose()
  }

  clear() {
    for (const m of this.kept.values()) m.dispose()
    this.kept.clear()
  }

  /** Clears it, and disposes anything handed in later (cards unmount after their grid). */
  close() {
    this.closed = true
    this.clear()
  }
}
