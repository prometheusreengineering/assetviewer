<script setup lang="ts">
import { computed, ref } from 'vue'
import { provideMinis } from '../minis'
import type { CosmeticItem, CosmeticProvider } from '../providers/types'
import ItemThumb from './ItemThumb.vue'

// Along the bottom while cards are ticked: what is selected and what can be done with it (the slot).
// items: the selected ones that pass the filter; total: how many are ticked.
const props = defineProps<{ provider: CosmeticProvider; items: CosmeticItem[]; total: number }>()
defineEmits<{ clear: [] }>()
const MOST = 6
const pictured = computed(() => props.items.slice(0, MOST))

const box = ref<HTMLElement>()
const layer = ref<HTMLElement>()
provideMinis(box, layer)
</script>

<template>
  <div class="tray" role="region" aria-label="Selection">
    <strong class="selcount">{{ total.toLocaleString() }} selected<small v-if="items.length !== total">, {{ items.length.toLocaleString() }} pass the filter</small></strong>
    <div ref="box" class="pics">
      <div ref="layer" class="layer" />
      <ItemThumb v-for="it in pictured" :key="it.id" :provider="provider" :item="it" class="pic" />
    </div>
    <button type="button" class="btn quiet" @click="$emit('clear')">Clear</button>
    <slot />
  </div>
</template>

<style scoped>
.tray { grid-column: 1; grid-row: 3; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; padding: 0.55rem 1rem; border-top: 1px solid var(--av-border); background: var(--av-card); }
.tray :deep(.btn:not(.main):not(.quiet)) { background: var(--av-hover); }
.selcount { font-weight: 500; }
.pics { position: relative; display: flex; flex: 1 1 0; min-width: 0; height: 2.75rem; overflow: hidden; }
.layer { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
.pic { width: 3.1rem; height: 2.75rem; }
@media (max-width: 768px) { .pics { display: none; } .selcount { flex: 1; } }
</style>
