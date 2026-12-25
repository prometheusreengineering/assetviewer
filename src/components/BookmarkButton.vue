<script setup lang="ts">
import { computed } from 'vue'
import { useCollections } from '../collections'

// The bookmark with the number of collections an item is in. A plain button: a grid shows dozens at once.
const props = defineProps<{ provider: string; itemId: string }>()
const n = computed(() => useCollections(props.provider).of(props.itemId).length)
</script>

<template>
  <button type="button" class="btn" :class="{ has: n }" :title="n ? `In ${n} collection${n === 1 ? '' : 's'}` : 'Add to a collection'">
    <i :class="n ? 'pi pi-bookmark-fill' : 'pi pi-bookmark'" />
    <span class="n">{{ n }}</span>
  </button>
</template>

<style scoped>
/* Looks like PrimeVue's small secondary button. */
.btn { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.3rem 0.55rem; border: 1px solid var(--p-button-secondary-border-color, var(--av-border)); border-radius: 6px; background: var(--p-button-secondary-background, var(--av-hover)); color: var(--p-button-secondary-color, var(--av-text)); font: inherit; font-size: 0.875rem; cursor: pointer; }
.btn:hover { background: var(--p-button-secondary-hover-background, var(--av-border)); }
.btn:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: 1px; }
.btn.has { color: var(--p-primary-color); }
.n { font-size: 0.8rem; font-variant-numeric: tabular-nums; }
</style>
