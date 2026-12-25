<script setup lang="ts">
import { computed } from 'vue'
import type { CosmeticProvider } from '../providers/types'

const props = defineProps<{ provider: CosmeticProvider }>()
const sources = computed(() => props.provider.sources?.() ?? [])
const emit = defineEmits<{ disconnected: [] }>()
// Providers fed by the viewer's own files (Essential) can be disconnected here.
async function disconnect() {
  await props.provider.setup?.disconnect?.()
  emit('disconnected')
}
</script>

<template>
  <div class="home">
    <article>
      <h1>Asset Viewer</h1>
      <p class="lead">
        An unofficial viewer for {{ sources.length ? 'the cosmetics of Minecraft clients and mods, all in one place' : `${provider.name} cosmetics` }}. Browse every hat, cloak, wing, pet and resource
        {{ sources.length ? 'they have' : provider.setup ? 'in your own game files' : 'on the public asset CDN' }}, preview them in 3D, try them on a player with your own skin, and download the source files.
      </p>

      <p class="start"><RouterLink class="btn main" :to="`/${provider.id}/everything`">Browse all</RouterLink></p>

      <p v-if="provider.setup?.disconnect" class="connected">
        Showing {{ provider.name }} cosmetics from your own files.
        <button type="button" class="btn" title="Forget the folders (and any copy kept in this browser)" @click="disconnect"><i class="pi pi-sign-out" />Disconnect</button>
      </p>

      <template v-if="sources.length">
        <h2>Providers</h2>
        <ul class="sources">
          <li v-for="s in sources" :key="s.id">
            <RouterLink :to="`/${s.id}`">{{ s.name }}</RouterLink>
            <span>{{ s.state === 'ready' ? `${s.count.toLocaleString()} items` : s.state === 'connect' ? 'Shown here once you connect your own files' : "Couldn't be loaded" }}</span>
          </li>
        </ul>
      </template>

      <h2>About</h2>
      <p>
        Asset Viewer is made by
        <a href="https://github.com/prometheusreengineering" target="_blank" rel="noopener">Prometheus Reengineering</a>,
        a small group building open tools around game assets. The project is open source on
        <a href="https://github.com/prometheusreengineering/assetviewer" target="_blank" rel="noopener">GitHub</a>.
      </p>

      <h2>Credits</h2>
      <ul>
        <li v-if="provider.about">
          Cosmetics, textures and models belong to their owners and are loaded from {{ provider.about.host }}. This project is not affiliated with
          {{ provider.about.owner }}.
        </li>
        <li v-for="c in provider.about?.credits ?? []" :key="c">{{ c }}</li>
        <li>Player skins are loaded from mc-heads.net.</li>
        <li>Built with Vue, PrimeVue and three.js.</li>
      </ul>
    </article>
  </div>
</template>

<style scoped>
.home { grid-row: 1 / -1; grid-column: 1 / -1; min-height: 0; overflow-y: auto; padding: 2.75rem clamp(1.25rem, 4vw, 3.4rem); }
article { max-width: 42rem; line-height: 1.6; color: var(--av-soft); }
h1 { margin: 0 0 1rem; font-size: clamp(1.9rem, 3.4vw, 2.7rem); font-weight: 500; line-height: 1.1; color: var(--av-text); }
.lead { font-size: 1.05rem; }
h2 { margin: 2.25rem 0 0.5rem; padding-top: 1.5rem; border-top: 1px solid var(--av-border); font-size: 1.25rem; font-weight: 500; color: var(--av-text); }
p, ul { margin: 0; }
.start { margin-top: 1.5rem; }
ul { padding-left: 1.2rem; }
ul.sources { padding: 0; list-style: none; }
.sources li { display: flex; justify-content: space-between; gap: 1rem; margin: 0; padding: 0.55rem 0; border-bottom: 1px solid var(--av-border); }
.sources li:last-child { border: 0; }
.sources span { color: var(--av-mute); }
li { margin-top: 0.3rem; }
a:not(.btn) { color: var(--p-primary-color); }
.connected { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-top: 1.25rem; }
</style>
