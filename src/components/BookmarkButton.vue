<script setup lang="ts">
import { computed } from 'vue'
import { useCollections } from '../collections'

// The bookmark with the number of collections an item is in. A plain button: a grid shows dozens at once.
const props = defineProps<{ provider: string; itemId: string; wide?: boolean }>()
const n = computed(() => useCollections(props.provider).of(props.itemId).length)
</script>

<template>
  <button type="button" class="mark" :class="[{ has: n }, wide && 'btn lift']" aria-haspopup="true" :title="n ? `In ${n} collection${n === 1 ? '' : 's'}` : 'Add to a collection'">
    <i :class="n ? 'pi pi-bookmark-fill' : 'pi pi-bookmark'" />
    <span v-if="wide">{{ n ? 'Saved' : 'Save' }}</span>
    <span v-show="n > 1" class="n">{{ n }}</span>
    <i v-if="wide" class="pi pi-chevron-down chev" />
  </button>
</template>

<style scoped>
.mark:not(.btn) { display: inline-flex; align-items: center; justify-content: center; gap: 0.3rem; min-width: 2rem; height: 2rem; padding: 0 0.5rem; border: 0; border-radius: var(--r-sm); background: none; color: var(--av-soft); font: inherit; cursor: pointer; }
.mark:not(.btn):hover { background: var(--av-hover); }
.mark:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: 1px; }
.mark.has .pi:not(.chev) { color: var(--p-primary-color); }
.n { font-size: var(--t-xs); font-variant-numeric: tabular-nums; }
</style>
