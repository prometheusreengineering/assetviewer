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
</script>

<template>
  <div ref="el" class="picker">
    <div class="find">
      <strong>{{ label }}</strong>
      <label class="search"><i class="pi pi-search" /><input v-model="query" type="search" :placeholder="`Search ${all.length.toLocaleString()}`" :aria-label="`Search ${label}`" /></label>
    </div>
    <CardGrid :key="category" class="cards" :provider="provider" :items="items" :cols="cols" :opened="worn" plain @open="(it) => $emit('pick', it)" />
    <p v-if="!items.length" class="none">Nothing matches.</p>
  </div>
</template>

<style scoped>
.picker { position: relative; display: flex; flex-direction: column; height: 17rem; border-top: 1px solid var(--av-border); }
.find { display: flex; align-items: center; gap: 1rem; padding: 0.4rem 1rem; border-bottom: 1px solid var(--av-border); }
.find strong { font-weight: 500; }
.search { display: flex; align-items: center; gap: 0.6rem; flex: 0 1 16rem; height: 2.1rem; padding: 0 0.7rem; margin-left: auto; border-radius: 9px; background: var(--av-card); }
.search:focus-within { outline: 2px solid var(--p-primary-color); }
.search .pi { font-size: 0.8rem; color: var(--av-mute); }
.search input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 0.85rem; }
.cards { flex: 1; }
.none { position: absolute; inset: 5rem 0 auto; margin: 0; text-align: center; color: var(--av-mute); }
</style>
