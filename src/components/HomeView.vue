<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowReactive } from 'vue'
import { saveData, whenIdle } from '../lazy'
import { provideMinis } from '../minis'
import { outfitSlots } from '../outfit'
import { loadProvider } from '../providers'
import { ALL, PROVIDERS } from '../providers/meta'
import type { CosmeticItem, CosmeticProvider, LoadedModel } from '../providers/types'
import { skinName } from '../skin'
import ItemThumb from './ItemThumb.vue'
import SideControls from './SideControls.vue'

// The page before any provider: what this is, the way into each of them, and the small print.
const REPO = 'https://github.com/prometheusreengineering/assetviewer'
const list = Object.values(PROVIDERS).filter((p) => p.id !== ALL)
const join = (words: string[], word: string) => words.slice(0, -1).join(', ') + ` ${word} ` + words.at(-1)
const owners = join([...new Set(list.flatMap((p) => p.about.owner.split(' or ')))], 'or')
const hosts = join(list.filter((p) => !p.local).map((p) => p.about.host), 'and')

// Each provider is shown by a player in two of its cosmetics. That takes its catalog, which the next click needs
// anyway: fetched once the page has nothing else to do, and not on a phone. Local ones need the viewer's files first.
const page = ref<HTMLElement>()
const layer = ref<HTMLElement>()
provideMinis(page, layer)
interface Look {
  provider: CosmeticProvider
  key: string
  load: () => Promise<LoadedModel>
}
const looks = shallowReactive(new Map<string, Look>())
function lookOf(p: CosmeticProvider): Look | undefined {
  const slots = outfitSlots(p)
  const pick = (name: RegExp) => {
    const slot = slots.find((s) => name.test(s.label))
    return slot && p.items(slot.id).find((it) => it.render === '3d')
  }
  const worn = [pick(/^wings/i) ?? pick(/^(cloaks|capes)/i), pick(/^hats/i)].filter((it): it is CosmeticItem => !!it)
  if (!worn.length || !p.dressPlayer) return undefined
  return { provider: p, key: worn.map((it) => it.id).join(), load: () => p.dressPlayer!(worn) }
}
let closed = false
onBeforeUnmount(() => (closed = true))
onMounted(() => {
  document.title = TITLE
  describes()?.setAttribute('content', DESCRIPTION)
  if (saveData() || window.matchMedia?.('(max-width: 768px)').matches) return
  whenIdle(async () => {
    for (const { id } of list.filter((p) => !p.local)) {
      if (closed) return
      try {
        const p = await loadProvider(id)
        await p.load()
        const look = lookOf(p)
        if (look) looks.set(id, look)
      } catch (e) {
        // Its own page says what is wrong; here it goes without a picture.
        console.warn('No preview of', id, e)
      }
    }
  })
})
</script>

<script lang="ts">
// As index.html has them: a provider's pages change both.
const describes = () => document.querySelector('meta[name="description"]')
const TITLE = document.title
const DESCRIPTION = describes()?.getAttribute('content') ?? ''
</script>

<template>
  <main ref="page" class="home">
    <div class="inner">
      <div ref="layer" class="layer" />
      <header class="top">
        <strong>Asset Viewer</strong>
        <SideControls class="controls" />
      </header>
      <section class="intro">
        <h1>Minecraft client cosmetics, in 3D</h1>
        <div class="start">
          <p>Browse hats, cloaks, wings, pets and emotes, try them on your own skin and download the files.</p>
          <RouterLink class="btn main go" :to="`/${ALL}`">Browse all providers</RouterLink>
        </div>
      </section>
      <nav class="cells" aria-label="Providers">
        <RouterLink v-for="p in list" :key="p.id" :to="`/${p.id}`" class="cell">
          <ItemThumb
            v-if="looks.get(p.id)"
            :provider="looks.get(p.id)!.provider"
            :model="{ id: `${p.id}:${skinName}:${looks.get(p.id)!.key}`, load: looks.get(p.id)!.load }"
            icon=""
            class="pic"
          />
          <span v-else class="pic"><i v-if="p.local" class="pi pi-folder-open" /></span>
          <span class="txt"><strong>{{ p.name }}</strong><small>{{ p.desc }}</small></span>
        </RouterLink>
      </nav>
      <footer class="foot">
        <p>
          Not affiliated with {{ owners }}. Cosmetics, textures and models belong to their owners and are loaded from {{ hosts }}, or
          read from your own files, which never leave your computer.
        </p>
        <p>
          Made by <a href="https://github.com/prometheusreengineering" target="_blank" rel="noopener">Prometheus Reengineering</a> with Vue, PrimeVue and
          three.js. Lunar Client's emotes use McHorse's Blockbuster model format, and player skins come from mc-heads.net.
        </p>
        <a class="source" :href="REPO" target="_blank" rel="noopener"><i class="pi pi-github" />Source on GitHub</a>
      </footer>
    </div>
  </main>
</template>

<style scoped>
.home { flex: 1; min-height: 0; overflow-y: auto; --pad: clamp(1.1rem, 4vw, 3.4rem); }
.inner { position: relative; min-height: 100%; display: flex; flex-direction: column; }
.layer { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.75rem var(--pad); }
.top strong { font-size: 1.05rem; font-weight: 600; white-space: nowrap; }
.controls { flex: 0 1 15rem; min-width: 0; }
.intro { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 1.2rem 3rem; padding: clamp(1.5rem, 5vh, 3.5rem) var(--pad) clamp(1.75rem, 5vh, 3.5rem); }
.start { flex: 0 1 26rem; }
h1 { margin: 0; max-width: 18ch; font-size: clamp(2.2rem, 5vw, 4.2rem); font-weight: 500; line-height: 1.02; letter-spacing: -0.025em; text-wrap: balance; }
.intro p { margin: 0 0 1.3rem; font-size: 1.1rem; line-height: 1.5; color: var(--av-soft); }
.go { height: 3.1rem; padding: 0 1.4rem; }
/* Divided like the cards of a category: hairlines, no boxes. */
.cells { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-top: 1px solid var(--av-border); }
.cell { display: flex; flex-direction: column; padding: 1.25rem var(--pad) 1.5rem; border-bottom: 1px solid var(--av-border); color: inherit; text-decoration: none; }
.cell:not(:nth-child(3n)) { border-right: 1px solid var(--av-border); }
.cell:hover { background: var(--av-card); }
.cell:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -2px; }
.pic { height: 13rem; margin-bottom: 1rem; display: grid; place-items: center; color: var(--av-mute); }
.pic .pi { font-size: 1.8rem; }
.txt strong { display: block; font-size: 1.4rem; font-weight: 500; }
.txt small { display: block; margin-top: 0.2rem; font-size: 0.9rem; color: var(--av-mute); }
.foot { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 1.25rem 3rem; margin-top: auto; padding: 2rem var(--pad); font-size: 0.85rem; line-height: 1.55; color: var(--av-mute); }
.foot p { flex: 1 1 20rem; margin: 0; max-width: 38rem; }
.foot a { color: var(--av-soft); }
.source { display: inline-flex; align-items: center; gap: 0.5rem; }
@media (max-width: 768px) {
  .cells { grid-template-columns: minmax(0, 1fr); }
  .cell { padding-block: 1rem; }
  .cell:not(:nth-child(3n)) { border-right: 0; }
  .pic { display: none; }
}
</style>
