import { inject, onBeforeUnmount, provide, watch, type InjectionKey, type Ref } from 'vue'
import type { LoadedModel } from './providers/types'
import type { MiniModels } from './three/miniModels'

/** What an ItemThumb draws its model with. */
export interface Minis {
  /** Resolves to whether the model is on screen; false keeps the icon. */
  show(el: HTMLElement, id: string, load: () => Promise<LoadedModel>, first?: boolean): Promise<boolean>
  hide(el: HTMLElement): void
  invalidate(): void
}
const MINIS: InjectionKey<Minis> = Symbol('minis')
export const injectMinis = () => inject(MINIS, undefined)

/**
 * Small turning models for the ItemThumbs below this component. `layer` is an element over the content of
 * `container` that their canvas goes into. three.js is only fetched once there is one to draw.
 */
export function provideMinis(container: Ref<HTMLElement | undefined>, layer: Ref<HTMLElement | undefined>) {
  let minis: Promise<MiniModels | undefined> | undefined
  let closed = false
  const start = () =>
    import('./three/miniModels').then(({ MiniModels }) => (closed || !container.value || !layer.value ? undefined : new MiniModels(container.value, layer.value)))
  const stop = () => {
    void minis?.then((m) => m?.dispose(), () => {})
    minis = undefined
  }
  const api: Minis = {
    async show(el, id, load, first) {
      try {
        const m = await (minis ??= start())
        return !!m && el.isConnected && (await m.show(el, id, load, first))
      } catch (e) {
        // No WebGL, or a tab from before a release: the icons do.
        console.warn('Small previews unavailable', e)
        return false
      }
    },
    hide: (el) => void minis?.then((m) => m?.hide(el), () => {}),
    invalidate: () => void minis?.then((m) => m?.invalidate(), () => {}),
  }
  provide(MINIS, api)
  // The place they are drawn in can come and go (a tray without a selection).
  watch(layer, (now) => !now && stop(), { flush: 'post' })
  onBeforeUnmount(() => {
    closed = true
    stop()
  })
  return api
}
