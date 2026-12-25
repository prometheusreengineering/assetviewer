import type { LoadedModel } from '../providers/types'
import { SharedRenderer, type Slot } from './sharedRenderer'
import { createQueue } from '../queue'

/** Small pictures don't need every frame. */
const MINI_FRAME = 33

interface Entry {
  id: string
  slot?: Slot
  model?: LoadedModel
}

/** Small turning models beside text (sidebar, outfit slots, selection): one WebGL context per place that has them. */
export class MiniModels {
  private renderer = new SharedRenderer({ corners: false, interval: MINI_FRAME })
  private entries = new Map<HTMLElement, Entry>()
  // One after the other: they are extras and mustn't hold up what the page is for.
  private queue = createQueue(1)
  private closed = false

  /** `layer` lies over the scrolled content of `container` (see SharedRenderer). */
  constructor(container: HTMLElement, layer: HTMLElement) {
    this.renderer.attach(container, layer)
  }

  /** Shows a model in `el`; `id` says which, so asking again for the same one changes nothing. */
  async show(el: HTMLElement, id: string, load: () => Promise<LoadedModel>, first = false): Promise<boolean> {
    if (this.entries.get(el)?.id === id) return true
    this.hide(el)
    const entry: Entry = { id }
    this.entries.set(el, entry)
    const current = () => !this.closed && this.entries.get(el) === entry
    try {
      const model = await this.queue(async () => (current() ? load() : undefined), () => (first ? 0 : 1))
      if (!model) return false
      if (!current()) {
        model.dispose()
        return false
      }
      entry.model = model
      entry.slot = { el, object: model.object, tick: model.tick, still: model.still }
      await this.renderer.add(entry.slot)
      return true
    } catch (e) {
      console.warn('Small preview', id, e)
      if (current()) this.entries.delete(el)
      return false
    }
  }

  hide(el: HTMLElement) {
    const e = this.entries.get(el)
    this.entries.delete(el)
    if (e?.slot) this.renderer.remove(e.slot)
    e?.model?.dispose()
  }

  /** The layout moved without a scroll. */
  invalidate() {
    this.renderer.invalidate()
  }

  dispose() {
    this.closed = true
    for (const el of [...this.entries.keys()]) this.hide(el)
    this.renderer.detach()
  }
}
