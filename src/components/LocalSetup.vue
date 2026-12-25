<script setup lang="ts">
import Checkbox from 'primevue/checkbox'
import Message from 'primevue/message'
import { computed, ref, watch } from 'vue'
import { formatBytes } from '../format'
import type { LocalSetup } from '../providers/localFiles'

// For clients without a public index: nothing of theirs is hosted here, the viewer points us at their own files.
const props = defineProps<{ setup: LocalSetup; name: string }>()
const emit = defineEmits<{ connected: [] }>()
const busy = ref(false)
const error = ref('')
const canPick = typeof window !== 'undefined' && 'showDirectoryPicker' in window
const state = computed(() => props.setup.state.value)
// However it got connected (picker, reconnect, or the dev hook), the page reloads its catalog.
watch(
  () => state.value.connected,
  (c) => c && emit('connected'),
)

async function run(fn: () => Promise<unknown>) {
  busy.value = true
  error.value = ''
  try {
    await fn()
  } catch (e) {
    // Closing the picker is not an error.
    if ((e as Error)?.name !== 'AbortError') error.value = (e as Error)?.message ?? String(e)
  } finally {
    busy.value = false
  }
}
const pick = () => run(() => props.setup.pick!())
const again = () => run(async () => (await props.setup.reconnect!(true)) || Promise.reject(new Error('Permission to read the folder was not given.')))

const chosen = ref<Record<string, File[]>>({})
const choose = (id: string, e: Event) => (chosen.value = { ...chosen.value, [id]: [...((e.target as HTMLInputElement).files ?? [])] })
const openDialog = (e: Event) => (e.currentTarget as HTMLElement).closest('section')?.querySelector('input')?.click()
const ready = computed(() => props.setup.folders.every((f) => f.optional || chosen.value[f.id]?.length))
const remember = ref(false)
const useFiles = () => run(() => props.setup.connect(chosen.value, remember.value))

// How much a remembered copy takes, shown before anything is stored.
const copySize = ref<number>()
watch([remember, chosen], async () => {
  copySize.value = undefined
  const files = chosen.value
  if (!remember.value || !ready.value || !props.setup.copySize) return
  const size = await props.setup.copySize(files).catch(() => undefined)
  if (files === chosen.value) copySize.value = size
})

// Pasted into the folder dialog's address bar, the default Windows paths jump straight there.
const copied = ref('')
async function copy(path: string) {
  try {
    await navigator.clipboard.writeText(path)
    copied.value = path
    setTimeout(() => copied.value === path && (copied.value = ''), 1500)
  } catch {}
}
</script>

<template>
  <div class="setup">
    <div class="intro">
      <h1>{{ setup.title }}</h1>
      <p class="lead">{{ setup.lead }}</p>
      <Message v-if="error" severity="error" class="msg">{{ error }}</Message>
      <Message v-else-if="state.error" severity="warn" class="msg">{{ state.error }}</Message>
      <button v-if="state.storedHandle && canPick && setup.reconnect" type="button" class="btn main again" :disabled="busy" @click="again"><i class="pi pi-refresh" />Reconnect remembered folder</button>
    </div>
    <div class="folders">
      <section v-for="f in setup.folders" :key="f.id" :class="{ got: chosen[f.id]?.length }">
        <h2>{{ f.label }} <small>{{ f.optional ? 'optional' : 'required' }}</small></h2>
        <div class="where">
          <code class="path">{{ f.path }}</code>
          <button type="button" class="btn quiet" title="Copy the path" @click="copy(f.path)">{{ copied === f.path ? 'Copied' : 'Copy' }}</button>
        </div>
        <div class="pick">
          <button type="button" class="btn" :class="chosen[f.id]?.length ? 'lift' : 'main'" @click="openDialog">{{ chosen[f.id]?.length ? 'Choose again' : 'Choose folder' }}</button>
          <span v-if="chosen[f.id]?.length" class="picked">{{ chosen[f.id]!.length.toLocaleString() }} {{ chosen[f.id]!.length === 1 ? 'file' : 'files' }} found</span>
          <span v-else class="picked none">{{ f.optional ? 'You can skip this' : 'Not chosen yet' }}</span>
        </div>
        <input type="file" webkitdirectory multiple hidden @change="(e) => choose(f.id, e)" />
      </section>
    </div>
    <div class="rest">
      <div class="go">
        <button type="button" class="btn main big" :disabled="!ready || busy" @click="useFiles"><i v-if="busy" class="pi pi-spin pi-spinner" />Show my cosmetics</button>
        <label class="remember" :title="`Keeps a copy of the chosen files in this browser's own storage (on this device only), so next time it opens by itself. Disconnect files, in ${name}'s menu, removes it.`">
          <Checkbox v-model="remember" binary />
          <span>Remember on this device<small v-if="copySize" class="size">keeps a copy of {{ formatBytes(copySize) }}</small></span>
        </label>
      </div>
      <p class="hint">
        Paste the path into the folder window's address bar. Your browser may ask whether to "upload" the files: that only
        lets this page read them, nothing leaves your computer.
      </p>
      <p class="hint">{{ setup.hint }}</p>
      <details v-if="canPick && setup.pick" class="fallback">
        <summary>Minecraft installed outside AppData? Choose its folder once and it is remembered</summary>
        <p class="hint">Chrome and Edge refuse folders inside AppData ("contains system files"), so this only works for other locations.</p>
        <button type="button" class="btn lift" :disabled="busy" @click="pick"><i class="pi pi-folder-open" />Choose .minecraft folder</button>
      </details>
    </div>
  </div>
</template>

<style scoped>
.setup { grid-row: 1 / -1; grid-column: 1 / -1; min-height: 0; overflow-y: auto; --pad: clamp(1.25rem, 4vw, 3.4rem); }
.intro, .rest { padding: 2.75rem var(--pad) 2rem; }
.intro > *, .rest > * { max-width: 42rem; }
h1 { margin: 0 0 1rem; max-width: 34rem; font-size: clamp(1.9rem, 3.4vw, 2.7rem); font-weight: 500; line-height: 1.1; text-wrap: balance; }
.lead { margin: 0; font-size: var(--t-lg); line-height: 1.5; color: var(--av-soft); }
.msg, .again { margin-top: 1.25rem; }
.folders { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr)); border-block: 1px solid var(--av-border); }
.folders section { padding: 1.9rem var(--pad); box-shadow: 1px 0 var(--av-border), 0 1px var(--av-border); }
.folders .got { background: var(--av-card); }
h2 { margin: 0; font-size: var(--t-xl); font-weight: 500; }
h2 small { font-size: var(--t-md); font-weight: 450; color: var(--av-mute); }
.where { display: flex; align-items: center; gap: 0.5rem; margin: 1.1rem 0 0.8rem; padding-left: 0.9rem; max-width: 30rem; border: 1px solid var(--av-border); border-radius: var(--r); }
.path { flex: 1; min-width: 0; font-size: var(--t-sm); overflow-wrap: anywhere; user-select: all; }
.pick, .go { display: flex; flex-wrap: wrap; align-items: center; gap: 0.9rem; }
.picked { font-size: var(--t-md); }
.picked.none { color: var(--av-mute); }
.go { gap: 1.5rem; }
.big { height: 3rem; padding: 0 1.4rem; }
.remember { display: flex; align-items: center; gap: 0.8rem; cursor: pointer; }
.size { display: block; color: var(--av-mute); }
.hint { margin: 1.25rem 0 0; font-size: var(--t-md); line-height: 1.55; color: var(--av-mute); }
.fallback { margin-top: 1.75rem; border-top: 1px solid var(--av-border); padding-top: 1rem; }
.fallback summary { cursor: pointer; }
.fallback .btn { margin-top: 1rem; }
</style>
