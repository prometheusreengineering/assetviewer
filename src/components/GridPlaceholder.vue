<script setup lang="ts">
defineProps<{ cols: number; view: 'grid' | 'list' }>()
</script>

<template>
  <div class="wait" aria-busy="true" aria-label="Loading">
    <div v-if="view === 'grid'" class="cards" :style="{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }">
      <div v-for="i in cols * 5" :key="i" class="blank"><div /></div>
    </div>
    <div v-else><div v-for="i in 24" :key="i" class="line" /></div>
  </div>
</template>

<style scoped>
/* Laid out like the grid and list that take its place. */
.wait { flex: 1; min-height: 0; overflow: hidden; }
.cards { display: grid; gap: 12px; padding: 16px; }
.blank { background: var(--av-card); border: 1px solid var(--av-border); border-radius: 10px; padding-bottom: 2.25rem; }
.blank div { aspect-ratio: 1; }
.line { height: 2.4rem; margin: 0 1rem; border-bottom: 1px solid var(--av-border); }
</style>
