<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { CosmeticItem, CosmeticProvider } from '../providers/types'
import CardGrid from './CardGrid.vue'

// What fits the chosen outfit slot, as turning models to pick from.
const props = defineProps<{ provider: CosmeticProvider; category: string; label: string; worn?: string }>()
defineEmits<{ pick: [item: CosmeticItem] }>()

const query = ref('')
watch(() => props.category, () => (query.value = ''))
// Only what can be worn (a few cosmetics are flat images without a model).
const all = computed(() => props.provider.items(props.category).filter((it) => it.render === '3d'))
const items = computed(() => {
  const words = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return words.length ? all.value.filter((it) => words.every((w) => it.name.toLowerCase().includes(w))) : all.value
})

const el = ref<HTMLElement>()
const cols = ref(6)
const CARD = 124
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(() => (cols.value = Math.max(2, Math.round((el.value?.clientWidth || 6 * CARD) / CARD))))
  observer.observe(el.value!)
})
onBeforeUnmount(() => observer?.disconnect())

// ---- height: drag the top edge (or arrow keys on it), double-click for the usual one ----
const HEIGHT_KEY = 'assetviewer.outfit.picker'
/** One row of cards stays in view, and the player keeps some room (the same limits as in the CSS). */
const MIN = 200
const maxHeight = () => Math.max(MIN, innerHeight - 260)
const height = ref<number>()
try {
  const n = Number(localStorage.getItem(HEIGHT_KEY))
  if (n >= MIN) height.value = n
} catch {}
function keep() {
  try {
    if (height.value) localStorage.setItem(HEIGHT_KEY, String(height.value))
    else localStorage.removeItem(HEIGHT_KEY)
  } catch {}
}
const resizeTo = (h: number) => (height.value = Math.round(Math.min(maxHeight(), Math.max(MIN, h))))
const current = () => el.value!.getBoundingClientRect().height
/** Where the drag began: pointer and height. */
const grabbed = ref<{ y: number; h: number }>()
function grab(e: PointerEvent) {
  if (e.button) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  grabbed.value = { y: e.clientY, h: current() }
}
function drag(e: PointerEvent) {
  const from = grabbed.value
  if (from && e.clientY !== from.y) resizeTo(from.h + from.y - e.clientY)
}
function drop() {
  if (!grabbed.value) return
  grabbed.value = undefined
  keep()
}
function step(by: number) {
  resizeTo(current() + by)
  keep()
}
function reset() {
  height.value = undefined
  keep()
}
</script>

<template>
  <div ref="el" class="picker" :style="height ? { '--picked': `${height}px` } : undefined">
    <div
      class="grip"
      :class="{ on: grabbed }"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Height of the item list"
      :aria-valuenow="height"
      tabindex="0"
      title="Drag to resize, double-click to reset"
      @pointerdown="grab"
      @pointermove="drag"
      @pointerup="drop"
      @lostpointercapture="drop"
      @keydown.up.prevent="step(40)"
      @keydown.down.prevent="step(-40)"
      @dblclick="reset"
    />
    <div class="find">
      <strong>{{ label }}</strong>
      <label class="search"><i class="pi pi-search" /><input v-model="query" type="search" :placeholder="`Search ${all.length.toLocaleString()}`" :aria-label="`Search ${label}`" /></label>
    </div>
    <CardGrid :key="category" class="cards" :provider="provider" :items="items" :cols="cols" :opened="worn" plain @open="(it) => $emit('pick', it)" />
    <p v-if="!items.length" class="none">Nothing matches.</p>
  </div>
</template>

<style scoped>
.picker { position: relative; display: flex; flex-direction: column; height: clamp(200px, var(--picked, 17rem), max(200px, calc(100dvh - 260px))); border-top: 1px solid var(--av-border); }
/* The edge itself is a hairline; what can be grabbed around it is wider. */
.grip { position: absolute; z-index: 5; inset: -6px 0 auto; height: 12px; cursor: ns-resize; touch-action: none; }
.grip::before { content: ''; position: absolute; left: 50%; top: 3px; width: 2.5rem; height: 5px; margin-left: -1.25rem; border-radius: 3px; background: var(--av-mute); }
.grip::after { content: ''; position: absolute; inset: 5px 0 auto; height: 2px; background: var(--p-primary-color); opacity: 0; }
.grip:hover::before, .grip.on::before, .grip:focus-visible::before { background: var(--p-primary-color); }
.grip:hover::after, .grip.on::after, .grip:focus-visible::after { opacity: 1; }
.grip:focus-visible { outline: 0; }
.find { display: flex; align-items: center; gap: 1rem; padding: 0.4rem 1rem; border-bottom: 1px solid var(--av-border); }
.find strong { font-weight: 500; }
.search { display: flex; align-items: center; gap: 0.6rem; flex: 0 1 16rem; height: 2.1rem; padding: 0 0.7rem; margin-left: auto; border-radius: 9px; background: var(--av-card); }
.search:focus-within { outline: 2px solid var(--p-primary-color); }
.search .pi { font-size: 0.8rem; color: var(--av-mute); }
.search input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 0.85rem; }
.cards { flex: 1; }
.none { position: absolute; inset: 5rem 0 auto; margin: 0; text-align: center; color: var(--av-mute); }
/* On a phone the page scrolls past it instead. */
@media (max-width: 768px) {
  .picker { height: 17rem; }
  .grip { display: none; }
}
</style>
