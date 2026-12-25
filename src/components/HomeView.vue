<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowReactive } from 'vue'
import { saveData, whenIdle } from '../lazy'
import { describePage } from '../pageMeta'
import { provideMinis } from '../minis'
import { outfitSlots } from '../outfit'
import { loadProvider } from '../providers'
import { ALL, PROVIDERS } from '../providers/meta'
import type { CosmeticItem, CosmeticProvider, LoadedModel } from '../providers/types'
import { skinName } from '../skin'
import ItemThumb from './ItemThumb.vue'
import SideControls from './SideControls.vue'

// The page before any provider: what this is, the way into each of them, who makes it and whose the cosmetics are.
const REPO = 'https://github.com/prometheusreengineering/assetviewer'
const list = Object.values(PROVIDERS).filter((p) => p.id !== ALL)
const join = (words: string[], word: string) => words.slice(0, -1).join(', ') + ` ${word} ` + words.at(-1)
const owners = join([...new Set(list.flatMap((p) => p.about.owner.split(' or ')))], 'or')

// Each provider is shown by a player in two of its cosmetics. That takes its catalog, which the next click needs
// anyway: fetched once the page has nothing else to do, and not on a phone. Local ones need the viewer's files first.
const page = ref<HTMLElement>()
const layer = ref<HTMLElement>()
provideMinis(page, layer)
interface Look {
  provider: CosmeticProvider
  key: string
  load: () => Promise<LoadedModel>
  names: string[]
}
const looks = shallowReactive(new Map<string, Look>())
/** The first wings and hat there are; `like` names ones to rather have. */
function lookOf(p: CosmeticProvider, like?: RegExp): Look | undefined {
  const slots = outfitSlots(p)
  const pick = (name: RegExp) => {
    const slot = slots.find((s) => name.test(s.label))
    const items = slot ? p.items(slot.id).filter((it) => it.render === '3d') : []
    return (like && items.find((it) => like.test(it.name))) ?? items[0]
  }
  const worn = [pick(/^wings/i) ?? pick(/^(cloaks|capes)/i), pick(/^hats/i)].filter((it): it is CosmeticItem => !!it)
  if (!worn.length || !p.dressPlayer) return undefined
  return { provider: p, key: worn.map((it) => it.id).join(), load: () => p.dressPlayer!(worn), names: worn.map((it) => it.name) }
}
// The big one at the top, from the first provider that is there.
const HERO = /^(Air Wings|Royal Crown)$/i
const hero = ref<string>()
const star = computed(() => (hero.value ? looks.get('hero') : undefined))
const modelOf = (l: Look) => ({ id: `${l.provider.id}:${skinName.value}:${l.key}`, load: l.load })
let closed = false
onBeforeUnmount(() => (closed = true))
onMounted(() => {
  describePage('/')
  if (saveData() || window.matchMedia?.('(max-width: 768px)').matches) return
  whenIdle(async () => {
    for (const { id } of list.filter((p) => !p.local)) {
      if (closed) return
      try {
        const p = await loadProvider(id)
        await p.load()
        const big = hero.value ? undefined : lookOf(p, HERO)
        if (big) {
          looks.set('hero', big)
          hero.value = p.name
        }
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

<template>
  <main ref="page" class="home">
    <div class="inner">
      <div ref="layer" class="layer" />
      <header class="top">
        <strong>Asset Viewer</strong>
        <SideControls class="controls" />
        <a class="btn square quiet" :href="REPO" target="_blank" rel="noopener" title="Source on GitHub" aria-label="Source on GitHub"><i class="pi pi-github" /></a>
      </header>

      <section class="hero">
        <figure v-if="star" class="star">
          <ItemThumb :provider="star.provider" :model="modelOf(star)" icon="" class="body" first />
          <figcaption>{{ join(star.names, 'and') }}, {{ hero }}</figcaption>
        </figure>
        <div class="say">
          <h1>Minecraft cosmetics, <em>in 3D.</em></h1>
          <p class="lead">Hats, cloaks, wings, pets and emotes from six clients. Turn them around, try them on your own skin and download the files.</p>
          <div class="acts">
            <RouterLink class="btn main big go" :to="`/${ALL}`">Browse everything</RouterLink>
            <RouterLink class="btn line big" :to="`/${ALL}/outfit`">Build an outfit</RouterLink>
          </div>
        </div>
      </section>

      <section class="part">
        <h2>Every client. <em>One viewer.</em></h2>
        <nav class="cells" aria-label="Providers">
          <RouterLink v-for="p in list" :key="p.id" :to="`/${p.id}`" class="cell">
            <ItemThumb v-if="looks.get(p.id)" :provider="looks.get(p.id)!.provider" :model="modelOf(looks.get(p.id)!)" icon="" class="pic" />
            <span v-else class="pic"><i v-if="p.local" class="pi pi-folder-open" /></span>
            <span class="txt"><strong>{{ p.name }}</strong><small>{{ p.desc }}</small></span>
          </RouterLink>
        </nav>
      </section>

      <section class="part split owners">
        <h2>Not <em>affiliated.</em></h2>
        <div>
          <p class="lead">This is a fan project. It is not affiliated with or endorsed by {{ owners }}. Cosmetics, textures and models belong to their owners.</p>
          <dl>
            <div v-for="p in list" :key="p.id"><dt>{{ p.name }}</dt><dd>{{ p.local ? 'Read from your own files, which never leave your computer' : `Loaded from ${p.about.host}` }}</dd></div>
          </dl>
        </div>
      </section>

      <section class="part split makers">
        <h2>Made by <em>Prometheus.</em></h2>
        <div>
          <p class="lead">Prometheus Reengineering takes Minecraft clients apart and shares what it learns, for free.</p>
          <div class="acts">
            <a class="btn line big" href="https://prometheusreengineer.ing" target="_blank" rel="noopener">Visit the website</a>
            <a class="btn line big" href="https://discord.gg/BFDWmPfmXg" target="_blank" rel="noopener"><i class="pi pi-discord" />Join the Discord</a>
          </div>
          <p class="fine">Built with Vue, PrimeVue and three.js. Lunar Client's emotes use McHorse's Blockbuster model format, and player skins come from mc-heads.net.</p>
        </div>
      </section>

      <section class="part split source">
        <h2>Open <em>source.</em></h2>
        <div>
          <p class="lead">All of the code is on GitHub under the AGPL. Read it, change it, or tell us what looks wrong.</p>
          <div class="acts">
            <a class="btn main big" :href="REPO" target="_blank" rel="noopener"><i class="pi pi-github" />See it on GitHub</a>
            <a class="btn line big" :href="`${REPO}/issues`" target="_blank" rel="noopener">Report a problem</a>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
/* The look of prometheusreengineer.ing: very large type in two tones, a lot of black, rounded panels. */
.home { flex: 1; min-height: 0; overflow-y: auto; --pad: max(clamp(1.1rem, 6vw, 5.4rem), (100vw - 84rem) / 2); }
.inner { position: relative; }
.layer { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
h1, h2 { margin: 0; font-weight: 500; line-height: 1; letter-spacing: -0.045em; text-wrap: balance; }
h1 { font-size: clamp(3.3rem, 8.2vw, 8rem); }
h2 { font-size: clamp(2.7rem, 6vw, 5.6rem); }
em { font-style: normal; color: var(--p-primary-color); }
.lead { margin: 0; max-width: 40rem; font-size: clamp(1.1rem, 1.4vw, 1.25rem); line-height: 1.6; color: var(--av-soft); }
.fine { margin: 2rem 0 0; max-width: 40rem; font-size: var(--t-md); line-height: 1.6; color: var(--av-mute); }
.acts { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 2rem; }
.big { height: 3.25rem; padding: 0 1.6rem; font-size: 1rem; }
.line { border: 1px solid var(--av-border); background: none; }

/* A bar that floats over everything, also over the models. */
.top { position: sticky; top: 1rem; z-index: 3; display: flex; align-items: center; gap: 0.4rem; width: fit-content; max-width: calc(100% - 2rem); margin: 1rem auto 0; padding: 0.4rem; border: 1px solid var(--av-border); border-radius: calc(var(--r) + 0.4rem); background: color-mix(in srgb, var(--av-card) 82%, transparent); backdrop-filter: blur(14px); }
.top strong { padding: 0 1.2rem 0 0.8rem; white-space: nowrap; }
.controls { flex: 0 1 15rem; min-width: 0; }
.top :deep(.entry), .top :deep(.btn) { background: none; }
.top :deep(.entry) { background: var(--av-hover); }
.top :deep(.btn:hover) { background: var(--av-hover); }

.hero { position: relative; display: flex; align-items: flex-end; min-height: min(calc(100dvh - 4.6rem), 58rem); padding: 4rem var(--pad) clamp(3rem, 9vh, 6rem); }
.say { position: relative; z-index: 3; max-width: 44rem; }
.say .lead { margin-top: 1.75rem; max-width: 34rem; }
/* Reaches up behind the bar: the player stands as tall as the page allows. */
.star { position: absolute; inset: -2rem 0 0 auto; width: 54%; margin: 0; }
.star .body { width: 100%; height: 100%; }
.star figcaption { position: absolute; right: var(--pad); bottom: clamp(3rem, 9vh, 6rem); font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace; font-size: var(--t-xs); color: var(--av-mute); }

.part { padding: clamp(4rem, 11vh, 8rem) var(--pad); border-top: 1px solid var(--av-border); }
.cells { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; margin-top: clamp(2rem, 6vh, 4rem); }
.cell { display: flex; flex-direction: column; padding: 1.5rem 1.75rem 1.75rem; border: 1px solid var(--av-border); border-radius: 28px; background: var(--av-card); color: inherit; text-decoration: none; transition: border-color 0.15s, background 0.15s; }
.cell:hover { border-color: var(--av-mute); background: var(--av-hover); }
.cell:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: 2px; }
.pic { height: 19rem; margin-bottom: 1.25rem; display: grid; place-items: center; color: var(--av-mute); }
.pic .pi { font-size: 3rem; }
.txt strong { display: block; font-size: clamp(1.5rem, 2.1vw, 1.85rem); letter-spacing: -0.02em; }
.txt small { display: block; margin-top: 0.4rem; font-size: var(--t-md); line-height: 1.5; color: var(--av-mute); }

.split { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 2rem 4rem; align-items: start; }
.split h2 { font-size: clamp(2.7rem, 5vw, 4.8rem); }
dl { margin: 2.5rem 0 0; }
dl div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.2rem 2rem; padding: 1.1rem 0; border-top: 1px solid var(--av-border); }
dl div:last-child { border-bottom: 1px solid var(--av-border); }
dt { font-size: var(--t-lg); font-weight: 500; }
dd { margin: 0; color: var(--av-mute); }

@media (max-width: 1000px) {
  .cells { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .split { grid-template-columns: minmax(0, 1fr); }
}
/* No players here (see above), so the type is the picture, and a player name would change nothing. */
@media (max-width: 768px) {
  .top :deep(.player) { display: none; }
  .controls { flex: none; }
  .hero { min-height: calc(100dvh - 9rem); }
  .cells { grid-template-columns: minmax(0, 1fr); gap: 0.6rem; }
  .cell { padding: 1.25rem 1.4rem; border-radius: 20px; }
  .pic { display: none; }
}
</style>
