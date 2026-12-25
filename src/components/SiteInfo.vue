<script setup lang="ts">
import { computed } from 'vue'
import { PROVIDERS } from '../providers/meta'
import { stats } from '../stats'

// The small print at the bottom of the sidebar.
const props = defineProps<{ provider: string }>()
const about = computed(() => PROVIDERS[props.provider]?.about)
</script>

<template>
  <footer class="foot">
    <p v-if="about">Not affiliated with {{ about.owner }}. Assets come from {{ about.host }}.</p>
    <p class="stats">
      <template v-if="stats">
        {{ stats.items.toLocaleString() }} items · {{ stats.files.toLocaleString() }} files<template v-if="stats.indexes.length"> · index</template>
        <code v-for="h in stats.indexes" :key="h" :title="h">{{ h.slice(0, 7) }}</code>
      </template>
    </p>
    <a href="https://github.com/prometheusreengineering/assetviewer" target="_blank" rel="noopener">Source on GitHub</a>
  </footer>
</template>

<style scoped>
.foot { padding: 0 0.3rem; font-size: 0.72rem; line-height: 1.45; color: var(--av-mute); overflow-wrap: anywhere; }
p { margin: 0 0 0.15rem; }
code { margin-left: 0.35rem; font-size: 0.68rem; }
a { color: inherit; }
</style>
