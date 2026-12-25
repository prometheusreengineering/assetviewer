import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'

/** Rows this close (px) to the visible part are mounted too, so scrolling finds them ready. */
const OVERSCAN = 600
/** Where nothing is laid out (tests, a hidden tab) the page is taken to be this big. */
const FALLBACK = { width: 1200, height: 2000 }

export const rem = () => (typeof document === 'undefined' ? 16 : parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)

/** Which rows of equal height are in view of a scrolling element. Only those are worth mounting. */
export function useVirtualRows(scroller: Ref<HTMLElement | null | undefined>, spec: { rows: () => number; height: () => number; before: number }) {
  const width = ref(FALLBACK.width)
  const height = ref(FALLBACK.height)
  const top = ref(0)
  let observer: ResizeObserver | undefined
  let el: HTMLElement | null | undefined

  const measure = () => {
    width.value = el?.clientWidth || FALLBACK.width
    height.value = el?.clientHeight || FALLBACK.height
  }
  const onScroll = () => (top.value = el!.scrollTop)
  const stop = () => {
    observer?.disconnect()
    el?.removeEventListener('scroll', onScroll)
  }
  watch(
    scroller,
    (next) => {
      stop()
      el = next
      if (!el) return
      measure()
      onScroll()
      el.addEventListener('scroll', onScroll, { passive: true })
      observer = new ResizeObserver(measure)
      observer.observe(el)
    },
    { immediate: true, flush: 'post' },
  )
  onBeforeUnmount(stop)

  // A shorter list (a search) can leave `top` past its end until the browser reports the corrected scroll.
  const at = computed(() => Math.max(0, Math.min(top.value, spec.before + spec.rows() * spec.height() - height.value)))
  // Two numbers rather than an object: a scroll within the same rows then renders nothing.
  const first = computed(() => Math.max(0, Math.floor((at.value - spec.before - OVERSCAN) / spec.height())))
  const last = computed(() => Math.min(spec.rows(), Math.ceil((at.value - spec.before + height.value + OVERSCAN) / spec.height())))
  return { width, height, top, first, last }
}
