<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { describePage } from '../pageMeta'
import { loadProvider } from '../providers'
import { ALL, PROVIDERS } from '../providers/meta'

// The page before any provider: a search through all of them, the way into each, who makes it and whose the cosmetics are.
const REPO = 'https://github.com/prometheusreengineering/assetviewer'
const list = Object.values(PROVIDERS).filter((p) => p.id !== ALL)
const owned = [...new Set(list.flatMap((p) => p.about.owner.split(' or ')))]
const owners = `${owned.slice(0, -1).join(', ')} or ${owned.at(-1)}`

const router = useRouter()
const text = ref('')
function search() {
  const q = text.value.trim()
  void router.push({ path: `/${ALL}`, query: q ? { q } : {} })
}
// Whoever goes to the field is about to need every catalog: fetched while they type. What fails is told on that page.
const ready = () => void loadProvider(ALL).then((p) => p.load()).catch(() => {})
onMounted(() => describePage('/'))
</script>

<template>
  <main class="home">
    <section class="find">
      <h1>Find any <em>cosmetic.</em></h1>
      <form class="field" role="search" @submit.prevent="search">
        <i class="pi pi-search" />
        <input v-model="text" type="search" enterkeyhint="search" placeholder="Try dragon" aria-label="Search every client" spellcheck="false" autocomplete="off" @focus.once="ready" />
        <!-- Both labels are always there, one unseen, so the button keeps its width. -->
        <button type="submit" class="btn main big go">
          <span :class="{ off: text.trim() }">Browse all</span>
          <span :class="{ off: !text.trim() }">Search</span>
        </button>
      </form>
      <p class="lead">Six Minecraft clients in one 3D viewer. Or start with one of them:</p>
      <nav class="clients" aria-label="Clients">
        <RouterLink v-for="p in list" :key="p.id" :to="`/${p.id}`" class="btn line client">{{ p.name }}</RouterLink>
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
        <p class="fine">© 2026 Prometheus Reengineering · AGPL-3.0-or-later · <a :href="`${REPO}/blob/main/NOTICE.md`" target="_blank" rel="noopener">Legal notices</a></p>
      </div>
    </section>
  </main>
</template>

<style scoped>
/* The look of prometheusreengineer.ing: very large type in two tones, a lot of black. */
.home { flex: 1; min-height: 0; overflow-y: auto; --pad: max(clamp(1.1rem, 6vw, 5.4rem), (100vw - 84rem) / 2); }
h1, h2 { margin: 0; font-weight: 500; line-height: 1; letter-spacing: -0.045em; text-wrap: balance; }
h1 { font-size: clamp(3.1rem, 8.4vw, 8rem); }
h2 { font-size: clamp(2.7rem, 5vw, 4.8rem); }
em { font-style: normal; color: var(--p-primary-color); }
.lead { margin: 0; max-width: 40rem; font-size: clamp(1.1rem, 1.4vw, 1.25rem); line-height: 1.6; color: var(--av-soft); }
.fine { margin: 2rem 0 0; max-width: 40rem; font-size: var(--t-md); line-height: 1.6; color: var(--av-mute); }
.fine a { color: var(--av-soft); }
.fine a:hover { color: var(--av-text); }
.acts { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 2rem; }
.big { height: 3.25rem; padding: 0 1.6rem; font-size: 1rem; }
.line { border: 1px solid var(--av-border); background: none; }

/* Not quite the whole height, so the next section shows there is more. */
.find { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: min(calc(100dvh - 5rem), 58rem); padding: 4rem var(--pad); text-align: center; }
.field { display: flex; align-items: center; gap: 0.9rem; width: 100%; max-width: 51rem; height: 5rem; margin-top: 3.25rem; padding: 0 0.85rem 0 1.75rem; border: 1px solid var(--av-thumb); border-radius: 22px; background: var(--av-card); }
.field:focus-within { border-color: var(--p-primary-color); outline: 1px solid var(--p-primary-color); }
.field .pi { flex: none; font-size: 1.35rem; color: var(--av-mute); }
.field input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: clamp(1.1rem, 1.6vw, 1.375rem); }
.field input::placeholder { color: var(--av-mute); }
.field input::-webkit-search-cancel-button { display: none; }
.find .lead { margin-top: 3.5rem; text-wrap: balance; }
.clients { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.6rem; margin-top: 1.5rem; }
.client { height: 3rem; padding: 0 1.25rem; border-radius: 1.5rem; }

.part { padding: clamp(4rem, 11vh, 8rem) var(--pad); border-top: 1px solid var(--av-border); }
.split { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 2rem 4rem; align-items: start; }
dl { margin: 2.5rem 0 0; }
dl div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.2rem 2rem; padding: 1.1rem 0; border-top: 1px solid var(--av-border); }
dl div:last-child { border-bottom: 1px solid var(--av-border); }
dt { font-size: var(--t-lg); font-weight: 500; }
dd { margin: 0; color: var(--av-mute); }

@media (max-width: 1000px) {
  .split { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 768px) {
  .field { gap: 0.7rem; height: 4.25rem; margin-top: 2.5rem; padding: 0 0.5rem 0 1.1rem; border-radius: 18px; }
  .field .big { padding: 0 1.2rem; }
  .find .lead { margin-top: 2.5rem; }
}
.go { display: grid; justify-items: center; }
.go span { grid-area: 1 / 1; }
.go .off { visibility: hidden; }
</style>
