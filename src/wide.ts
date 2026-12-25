import { onBeforeUnmount, ref } from 'vue'

/** Whether there is room for the details panel beside the cards; otherwise it opens over the page. */
const QUERY = '(min-width: 1101px)'
export function useWide() {
  const mq = window.matchMedia?.(QUERY)
  const wide = ref(!!mq?.matches)
  const update = () => (wide.value = !!mq?.matches)
  mq?.addEventListener?.('change', update)
  onBeforeUnmount(() => mq?.removeEventListener?.('change', update))
  return wide
}
