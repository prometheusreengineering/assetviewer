<script setup lang="ts">
import Button from 'primevue/button'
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
const openDialog = (e: Event) => (e.currentTarget as HTMLElement).closest('li')?.querySelector('input')?.click()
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
    <article>
      <h1>{{ setup.title }}</h1>
      <p class="lead">{{ setup.lead }}</p>

      <Message v-if="error" severity="error" class="msg">{{ error }}</Message>
      <Message v-else-if="state.error" severity="warn" class="msg">{{ state.error }}</Message>

      <div v-if="state.storedHandle && canPick && setup.reconnect" class="row">
        <Button label="Reconnect remembered folder" icon="pi pi-refresh" :loading="busy" @click="again" />
      </div>

      <ol class="steps">
        <li v-for="f in setup.folders" :key="f.id">
          <div class="step-head">
            <strong>{{ f.label }}{{ f.optional ? ' (optional)' : '' }}</strong>
            <Button label="Choose" icon="pi pi-folder-open" size="small" severity="secondary" @click="openDialog" />
            <span v-if="chosen[f.id]?.length" class="picked icon-text"><i class="pi pi-check" />{{ chosen[f.id]!.length.toLocaleString() }} {{ chosen[f.id]!.length === 1 ? 'file' : 'files' }}</span>
          </div>
          <code class="path">{{ f.path }}</code>
          <Button :icon="copied === f.path ? 'pi pi-check' : 'pi pi-copy'" size="small" text rounded title="Copy the path" @click="copy(f.path)" />
          <input type="file" webkitdirectory multiple hidden @change="(e) => choose(f.id, e)" />
        </li>
      </ol>
      <div class="go">
        <Button label="Show my cosmetics" icon="pi pi-check" :disabled="!ready" :loading="busy" @click="useFiles" />
        <label class="remember" :title="`Keeps a copy of the chosen files in this browser's own storage (on this device only), so next time it opens by itself. Disconnect on the ${name} home page removes it.`">
          <Checkbox v-model="remember" binary /> Remember on this device
          <span v-if="copySize" class="size">(keeps a copy of {{ formatBytes(copySize) }})</span>
        </label>
      </div>
      <p class="hint">
        Tip: paste the path into the folder dialog's address bar. Your browser may ask whether to "upload" the files: that
        only lets this page read them, nothing leaves your computer. {{ setup.hint }}
      </p>

      <details v-if="canPick && setup.pick" class="fallback">
        <summary>Minecraft installed outside AppData? Choose its folder once and it is remembered</summary>
        <p class="hint">Chrome and Edge refuse folders inside AppData ("contains system files"), so this only works for other locations.</p>
        <Button label="Choose .minecraft folder" icon="pi pi-folder-open" size="small" severity="secondary" :loading="busy" @click="pick" />
      </details>
    </article>
  </div>
</template>

<style scoped>
.setup { flex: 1; overflow-y: auto; padding: 3rem 1.5rem; }
article { max-width: 44rem; margin: 0 auto; line-height: 1.6; }
h1 { margin: 0 0 0.75rem; font-size: 1.8rem; }
.lead { opacity: 0.85; }
.row { display: flex; flex-wrap: wrap; gap: 0.75rem; margin: 1rem 0; }
.steps { padding-left: 1.2rem; margin: 1.25rem 0; display: flex; flex-direction: column; gap: 1rem; }
.step-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; }
.picked { color: var(--p-primary-color); gap: 0.35rem; }
.path { font-size: 0.85rem; opacity: 0.8; user-select: all; }
.hint { font-size: 0.9rem; opacity: 0.7; margin-top: 1rem; }
.go { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; }
.remember { display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.95rem; }
.size { opacity: 0.7; }
.msg { margin: 1rem 0; }
.fallback { margin-top: 1.5rem; border: 1px solid var(--av-border); border-radius: 8px; padding: 0.75rem 1rem; }
.fallback summary { cursor: pointer; }
</style>
