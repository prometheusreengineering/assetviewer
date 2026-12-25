<script setup lang="ts">
import Dialog from 'primevue/dialog'
import ProgressBar from 'primevue/progressbar'
import type { AsyncZippable } from 'fflate'
import { computed, ref } from 'vue'
import { download } from '../download'
import { formatBytes } from '../format'
import type { CosmeticItem, CosmeticProvider } from '../providers/types'
import { provideMinis } from '../minis'
import CloseIcon from './CloseIcon.vue'
import ItemThumb from './ItemThumb.vue'

const props = defineProps<{ provider: CosmeticProvider; items: CosmeticItem[]; name: string; disabled?: boolean; main?: boolean }>()

const open = ref(false)
const phase = ref<'confirm' | 'fetching' | 'zipping' | 'done' | 'error'>('confirm')
const done = ref(0)
const failed = ref<string[]>([])
const message = ref('')
let cancelled = false

const estimate = computed(() => (open.value ? props.items.reduce((s, it) => s + (props.provider.estimateSize?.(it) ?? 0), 0) : 0))
const mb = formatBytes
/** The dialog lists this many; the rest is a number. */
const LISTED = 8
const listed = computed(() => (open.value ? props.items.slice(0, LISTED) : []))
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'item'

function start() {
  open.value = true
  phase.value = 'confirm'
  done.value = 0
  failed.value = []
}

async function run() {
  cancelled = false
  phase.value = 'fetching'
  const tree: AsyncZippable = {}
  const used = new Set<string>()
  const queue = [...props.items]
  // A few items at a time; the bytes come from the hash cache when already seen.
  const worker = async () => {
    for (let it = queue.shift(); it && !cancelled; it = queue.shift()) {
      try {
        const files = await props.provider.sourceFiles!(it)
        let dir = `${slug(it.category)}/${slug(it.name)}`
        if (used.has(dir)) dir += `_${slug(it.id)}`
        used.add(dir)
        for (const f of files) {
          // Images are already compressed; storing them is much faster.
          tree[`${dir}/${f.name}`] = [f.data, { level: /\.(webp|avif|png|gif|jpe?g)$/i.test(f.name) ? 0 : 6 }]
        }
      } catch (e) {
        failed.value.push(`${it.name}: ${e}`)
      }
      done.value++
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  const { zip } = await import('fflate')
  if (cancelled) return
  phase.value = 'zipping'
  zip(tree, (err, data) => {
    if (cancelled) return
    if (err) {
      phase.value = 'error'
      message.value = String(err)
      return
    }
    download(`${slug(props.name)}.zip`, data as Uint8Array<ArrayBuffer>, 'application/zip')
    phase.value = 'done'
    message.value = `${mb(data.length)} · ${props.items.length - failed.value.length} items`
  })
}

function cancel() {
  cancelled = true
  open.value = false
}
const list = ref<HTMLElement>()
const layer = ref<HTMLElement>()
provideMinis(list, layer)
</script>

<template>
  <button type="button" class="btn" :class="{ main }" :disabled="disabled || !items.length || !provider.sourceFiles" @click="start"><i class="pi pi-download" />Export</button>
  <Dialog :visible="open" modal :draggable="false" :header="`Export ${items.length.toLocaleString()} ${items.length === 1 ? 'item' : 'items'}`" :style="{ width: 'min(500px, 94vw)' }" @update:visible="(v: boolean) => !v && cancel()">
    <template #closeicon><CloseIcon /></template>
    <div ref="list" class="list">
      <div class="inner">
        <div ref="layer" class="layer" />
        <div v-for="it in listed" :key="it.id" class="row">
          <ItemThumb :provider="provider" :item="it" class="pic" />
          <span class="what"><span class="item">{{ it.name }}</span><span class="dim">{{ slug(it.category) }}/{{ slug(it.name) }}/</span></span>
          <span class="dim">{{ mb(provider.estimateSize?.(it) ?? 0) }}</span>
        </div>
        <p v-if="items.length > LISTED" class="more dim">and {{ (items.length - LISTED).toLocaleString() }} more</p>
      </div>
    </div>
    <div class="body">
      <p v-if="phase === 'confirm'" class="dim">One ZIP of the source files, about {{ mb(estimate) }}, with a folder for each item.{{ items.length > 300 ? ' This can take a while.' : '' }}</p>
      <template v-else-if="phase === 'fetching' || phase === 'zipping'">
        <ProgressBar :value="Math.round((done / Math.max(items.length, 1)) * 100)" :mode="phase === 'zipping' ? 'indeterminate' : 'determinate'" :show-value="false" class="progress" />
        <p class="dim">{{ phase === 'zipping' ? 'Building the ZIP…' : `Collecting files, ${done.toLocaleString()} of ${items.length.toLocaleString()}` }}</p>
      </template>
      <p v-else-if="phase === 'done'">Downloaded ({{ message }}).</p>
      <p v-else class="err">{{ message }}</p>
      <details v-if="failed.length" class="failed">
        <summary>{{ failed.length }} {{ failed.length === 1 ? 'item' : 'items' }} failed</summary>
        <div v-for="f in failed" :key="f">{{ f }}</div>
      </details>
    </div>
    <template #footer>
      <button v-if="phase === 'confirm' || phase === 'fetching' || phase === 'zipping'" type="button" class="btn lift" @click="cancel">Cancel</button>
      <button v-if="phase === 'confirm'" type="button" class="btn main go" @click="run"><i class="pi pi-download" />Export {{ mb(estimate) }}</button>
      <button v-if="phase === 'done' || phase === 'error'" type="button" class="btn main" @click="open = false">Close</button>
    </template>
  </Dialog>
</template>

<style scoped>
.list { max-height: 44vh; overflow-y: auto; border-top: 1px solid var(--av-border); }
.inner { position: relative; }
.layer { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
.row { display: flex; align-items: center; gap: 0.9rem; padding: 0.4rem 0; border-bottom: 1px solid var(--av-border); }
.pic { width: 52px; height: 44px; }
.what { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.item { font-weight: 500; }
.item, .what .dim { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dim { color: var(--av-mute); font-size: var(--t-sm); }
.more { padding: 0.6rem 0; }
.body { display: flex; flex-direction: column; gap: 0.75rem; margin-top: 1rem; }
.progress { height: 6px; }
p { margin: 0; }
.err { color: var(--p-red-400); }
.failed { font-size: var(--t-sm); max-height: 10rem; overflow: auto; }
</style>
