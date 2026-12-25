import type { InjectionKey, Ref } from 'vue'
import type { ModelCache } from '../modelCache'
import type { SharedRenderer, SlotRect } from '../three/sharedRenderer'

/** What a card gets from the grid it sits in. */
export interface GridContext {
  renderer: Pick<SharedRenderer, 'add' | 'remove' | 'invalidate'>
  models: ModelCache
  /** Where the preview of the card at `index` is inside the scrolling element's visible part (px). */
  place(index: number, top?: number): SlotRect
  /** How far that is from the middle of the view: what's on screen loads first. */
  distance(index: number): number
  /** The collection panel all cards share, and the item it is open for. */
  openPanel(e: Event, id: string): void
  panelFor: Ref<string | null>
}
export const GRID: InjectionKey<GridContext> = Symbol('grid')
