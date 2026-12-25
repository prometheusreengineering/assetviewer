<script setup lang="ts">
import Menu from 'primevue/menu'
import Slider from 'primevue/slider'
import Select from 'primevue/select'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getFileBuffer } from '../cdn'
import { notify } from '../dialogs'
import { modelRows, rowsOf, type Row } from '../details'
import { download } from '../download'
import { formatBytes } from '../format'
import { posesOf, useOutfit } from '../outfit'
import type { CosmeticItem, CosmeticProvider, LoadedModel, RawFile, SourceGroup, Timeline } from '../providers/types'
import { itemPath } from '../share'
import { emoteInOutfit, playerEmoteId, showOnPlayer, skinName } from '../skin'
import { setWireframe, Viewer } from '../three/viewer'
import { autoRotate, freeRotate, sound, wireframe } from '../viewPrefs'
import { zipFiles } from '../zip'
import AnimatedImage from './AnimatedImage.vue'
import CloseIcon from './CloseIcon.vue'
import CollectionPicker from './CollectionPicker.vue'
import ControlsHelp from './ControlsHelp.vue'

// The item beside the grid. `sheet`: there is no room beside it, so it lies over the page and can be closed.
const props = defineProps<{ provider: CosmeticProvider; item: CosmeticItem | null; sheet?: boolean }>()
const emit = defineEmits<{ close: []; expand: [expanded: boolean] }>()
const route = useRoute()
const router = useRouter()

const canvasHost = ref<HTMLElement>()
const imgSrc = ref('')
const imgFrames = ref<{ frameW?: number; frameH?: number; frametimeMs: number }>()
const raw = ref<RawFile>()
const loading = ref(false)
const error = ref('')
const hasModel = ref(false)
const states = ref<string[]>([])
const state = ref('')
// Colour variants
const variants = ref<string[]>([])
const variant = ref('')
// One-sided cosmetics (Essential)
const sides = ref<string[]>([])
const side = ref('')
const timeline = shallowRef<Timeline>()
const tlTime = ref(0)
const playing = ref(true)
const shown = shallowRef<CosmeticItem | null>(null)
const isEmote = computed(() => shown.value?.category === 'emotes' || shown.value?.category === 'emote')
const hasSound = ref(false)
// Animation names as people read them: idle_special_1 -> Idle special 1
const stateOptions = computed(() => states.value.map((s) => ({ value: s, label: (s.charAt(0).toUpperCase() + s.slice(1)).replace(/[_.]+/g, ' ') })))
// Wearable on the player: 3D cosmetics (not emotes) when the provider can dress a player.
const canDress = computed(() => !!props.provider.dressPlayer && shown.value?.render === '3d' && !isEmote.value)
const dressed = computed(() => canDress.value && showOnPlayer.value)
const poses = computed(() => (props.provider.dressPlayer ? posesOf(props.provider) : []))
/** An emote the outfit can take as its pose. */
const isPose = computed(() => !!shown.value && isEmote.value && poses.value.some((e) => e.id === shown.value!.id))
const emoteOptions = computed(() => (canDress.value ? poses.value.map((e) => ({ label: e.name, value: e.id })) : []))

// ---- the outfit ----
const look = computed(() => useOutfit(props.provider))
const wearable = computed(() => !!props.item && look.value.canWear(props.item))
const worn = computed(() => !!props.item && look.value.wornIds.value.has(props.item.id))
const wearNote = ref('')
async function wear() {
  await look.value.toggle(props.item!)
  wearNote.value = look.value.note.value
}
function usePose() {
  look.value.setEmote(shown.value!.id)
  router.push(`/${props.provider.id}/outfit`)
}
const inOutfit = computed(() => isPose.value && emoteInOutfit.value && look.value.worn.value.length > 0)
const usesSkin = computed(() => isEmote.value || dressed.value)

let model: LoadedModel | undefined
let viewer: Viewer | undefined
// The model's own turn before auto-rotate adds to it; a GLB is exported at this angle.
let restRotation = 0
let token = 0
const dimTick = ref(0)

// ---- details: what the viewer adds, and everything the provider says itself ----
/** The provider's own data; undefined while it is read. */
const source = shallowRef<{ title: string; rows: Row[] }[]>()
const sourceError = ref(false)
const fromModel = shallowRef<Row[]>([])
/** In All providers an item knows its client. */
const owner = computed(() => String(props.item?.fields.provider ?? props.provider.name))
const infoRows = computed((): Row[] => {
  if (dimTick.value < 0 || !props.item) return []
  // A row that only repeats the provider goes to its section, unless the provider doesn't have it after all.
  const repeats = props.provider.repeats?.(props.item) ?? {}
  const theirs = source.value && new Set(source.value.flatMap((g) => g.rows.map(([k]) => k)))
  const own = Object.entries(props.provider.info?.(props.item) ?? {}).filter(([k]) => !repeats[k] || (theirs && !theirs.has(repeats[k]!)))
  const seen = new Set(own.map(([k]) => k))
  return [...own, ...fromModel.value.filter(([k]) => !seen.has(k))]
})
async function readSource(item: CosmeticItem) {
  const mine = token
  let groups: SourceGroup[] = []
  let failed = false
  try {
    groups = (await props.provider.source?.(item)) ?? []
  } catch {
    failed = true
  }
  if (mine !== token) return
  source.value = groups.map((g) => ({ title: g.title, rows: rowsOf(g.data) })).filter((g) => g.rows.length)
  sourceError.value = failed
}

function clear() {
  token++
  viewer?.setModel(undefined)
  model = undefined
  hasModel.value = false
  imgSrc.value = ''
  imgFrames.value = undefined
  raw.value = undefined
  states.value = []
  state.value = ''
  variants.value = []
  variant.value = ''
  hasSound.value = false
  sides.value = []
  side.value = ''
  timeline.value = undefined
  tlTime.value = 0
  playing.value = true
  loading.value = false
  error.value = ''
}
function teardown() {
  clear()
  viewer?.dispose()
  viewer = undefined
  shown.value = null
}

function stage(host: HTMLElement) {
  if (viewer) return viewer
  viewer = new Viewer(host, freeRotate.value)
  viewer.autoRotate = autoRotate.value
  viewer.onFrame = ({ timeline: tl }) => {
    // Only refresh the scrubber when it visibly moves.
    if (tl && Math.abs(tl.time - tlTime.value) >= 0.05) tlTime.value = Math.round(tl.time * 20) / 20
  }
  return viewer
}

async function open(item: CosmeticItem) {
  const again = shown.value?.id === item.id
  clear()
  const mine = token
  shown.value = item
  loading.value = true
  if (!again) {
    wearNote.value = ''
    source.value = undefined
    sourceError.value = false
    fromModel.value = []
  }
  void readSource(item)
  // width/height are read from the file header (a few bytes), then the info rows refresh
  void props.provider.ensureDimensions?.([item], () => {}, new AbortController().signal).then(() => dimTick.value++)
  try {
    if (item.render === 'file') {
      const file = await props.provider.rawFile!(item)
      // The panel can move on to another item while this one loads.
      if (mine === token) raw.value = file
      return
    }
    if (item.render === 'image') {
      const frames = item.fields.animated ? await props.provider.imageFrames?.(item) : undefined
      const src = await props.provider.imageUrl(item)
      if (mine === token) {
        imgFrames.value = frames
        imgSrc.value = src
      }
      return
    }
    const emote = playerEmoteId.value ? props.provider.itemById?.(playerEmoteId.value) : undefined
    const loaded = await (inOutfit.value
      ? props.provider.dressPlayer!(look.value.worn.value, item)
      : dressed.value
        ? props.provider.dressPlayer!([item], emote)
        : props.provider.loadModel(item))
    await nextTick()
    const host = canvasHost.value
    if (!host || mine !== token) {
      loaded.dispose()
      return
    }
    model = loaded
    restRotation = loaded.object.rotation.y
    // ".webp, .obj, .json": the distinct extensions of the source files in the zip
    zipExts.value = [...new Set(loaded.files.map((f) => '.' + (f.name.split('.').pop() ?? '').toLowerCase()))].join(', ')
    // (a dressed player's triangles and files aren't the item's own)
    if (!inOutfit.value && !dressed.value) fromModel.value = modelRows(loaded)
    hasModel.value = true
    setWireframe(loaded, wireframe.value)
    states.value = loaded.states
    timeline.value = loaded.timeline
    state.value = loaded.state
    hasSound.value = !!loaded.hasSound
    loaded.setSound?.(sound.value)
    variants.value = loaded.variants ?? []
    variant.value = loaded.variant ?? ''
    sides.value = loaded.sides ?? []
    side.value = loaded.side ?? ''
    const v = stage(host)
    // Another item starts from the front; the same one (a new skin, a pose) stays as it was turned.
    if (!again) v.setFreeRotate(freeRotate.value)
    v.setModel(loaded, false)
  } catch (e) {
    if (mine === token) error.value = String(e)
  } finally {
    if (mine === token) loading.value = false
  }
}

watch(
  () => props.item,
  (it) => {
    if (!it) return teardown()
    // The same item from a reloaded catalog is a new object.
    void open(it)
  },
)
watch(wireframe, (on) => {
  if (model) setWireframe(model, on)
  viewer?.invalidate()
})
watch(autoRotate, (on) => viewer && (viewer.autoRotate = on))
watch(freeRotate, (f) => viewer?.setFreeRotate(f))
watch(state, (s) => {
  model?.setState(s)
  viewer?.invalidate()
})
watch(variant, async (v) => {
  if (v && model?.variant !== v) await model?.setVariant?.(v)
  viewer?.invalidate()
})
watch(side, (s) => {
  if (s && model?.side !== s) model?.setSide?.(s)
  viewer?.invalidate()
})
watch(sound, (on) => model?.setSound?.(on))
// The player name changed: redraw anything wearing the skin.
watch(skinName, () => usesSkin.value && shown.value && open(shown.value))
watch([showOnPlayer, playerEmoteId], () => canDress.value && shown.value && open(shown.value))
watch(emoteInOutfit, () => isPose.value && shown.value && open(shown.value))
// A link (?item=) already has the item when the panel mounts, so the watch above never fires for it.
onMounted(() => props.item && open(props.item))
onBeforeUnmount(teardown)

// ---- large view ----
const expanded = ref(false)
watch(expanded, (v) => emit('expand', v))
watch(() => props.item, (it) => !it && (expanded.value = false))
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return
  // A dialog or an open list takes its own Escape.
  if (document.querySelector('.p-dialog-mask, .p-popover, .p-select-overlay, .p-menu-overlay')) return
  if (expanded.value) expanded.value = false
  else if (props.sheet && props.item) emit('close')
}
onMounted(() => addEventListener('keydown', onKey))
onBeforeUnmount(() => removeEventListener('keydown', onKey))

const copied = ref(false)
async function copyLink() {
  try {
    // Beside the grid the first item shows without being in the address.
    const href = itemPath(props.provider, props.item!) ?? router.resolve({ path: route.path, query: { ...route.query, item: props.item!.id } }).href
    await navigator.clipboard.writeText(new URL(href, location.href).href)
  } catch {
    return notify('Could not copy the link', 'The browser blocked clipboard access. Copy it from the address bar instead.', 'pi pi-exclamation-triangle')
  }
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}

function togglePlay() {
  if (!timeline.value) return
  playing.value = !playing.value
  timeline.value.paused = !playing.value
}
function seek(v: number | number[]) {
  const t = Array.isArray(v) ? v[0]! : v
  tlTime.value = t
  timeline.value?.seek(t)
}

const slug = () => (shown.value?.name ?? 'item').toLowerCase().replace(/[^a-z0-9]+/g, '_')

// Download menu: each option says what the file(s) contain.
const downloadMenu = ref<InstanceType<typeof Menu>>()
const zipExts = ref('')
const downloadOptions = computed(() => {
  if (hasModel.value) {
    // A single source file is downloaded as is, not zipped.
    const only = !inOutfit.value && model?.files.length === 1 ? model.files[0]! : undefined
    const ext = only?.name.split('.').pop()?.toLowerCase() ?? ''
    return [
      only
        ? { label: `${ext.toUpperCase()} (.${ext})`, sub: 'Original source file', icon: 'pi pi-file', command: () => download(only.name, only.data as Uint8Array<ArrayBuffer>, 'application/octet-stream') }
        : { label: inOutfit.value ? 'ZIP' : `ZIP (${zipExts.value})`, sub: 'Original source files', icon: 'pi pi-folder', command: downloadZip },
      { label: 'GLB (.glb)', sub: 'One 3D file, made here, for Blender and other apps', icon: 'pi pi-box', command: downloadGlb },
    ]
  }
  if (imgSrc.value) {
    const ext = (props.item?.fields.ext as string) || 'webp'
    return [{ label: `${ext.toUpperCase()} (.${ext})`, sub: 'Original source file', icon: 'pi pi-image', command: () => downloadUrl(imgSrc.value, imageName()) }]
  }
  if (raw.value) {
    const r = raw.value
    const ext = r.name.includes('.') ? r.name.split('.').pop()! : ''
    return [{ label: ext ? `${ext.toUpperCase()} (.${ext})` : `${r.name} (no extension)`, sub: 'Original source file', icon: 'pi pi-file', command: () => downloadUrl(r.url, r.name) }]
  }
  return []
})

async function downloadZip() {
  // Worn with the outfit, the model's files are the cosmetics'.
  const files = (inOutfit.value && (await props.provider.sourceFiles?.(shown.value!))) || model!.files
  download(`${slug()}.zip`, zipFiles(files), 'application/zip')
}

async function downloadGlb() {
  // The exporter is its own chunk: a tab left open across a release can't find its old file any more.
  const exporter = await import('three/examples/jsm/exporters/GLTFExporter.js').catch(() => undefined)
  if (!exporter) return notify('GLB export unavailable', 'Asset Viewer was updated since this page opened. Reload the page and try again.', 'pi pi-exclamation-triangle')
  const m = model
  if (!m) return
  // Exported at its own angle, not wherever auto-rotate has got to (the writer reads it asynchronously).
  const spin = m.object.rotation.y
  m.object.rotation.y = restRotation
  if (viewer) viewer.autoRotate = false
  const done = () => {
    if (viewer) viewer.autoRotate = autoRotate.value
    m.object.rotation.y = spin
  }
  new exporter.GLTFExporter().parse(
    m.object,
    (result) => {
      done()
      download(`${slug()}.glb`, result as ArrayBuffer, 'model/gltf-binary')
    },
    (e) => {
      done()
      error.value = String(e)
    },
    { binary: true },
  )
}

async function downloadUrl(url: string, name: string) {
  // Via the hash-keyed cache: a plain fetch can reuse the <img>'s non-CORS cache entry and fail.
  // blob: URLs (displayed images) are same-origin; CDN URLs go through the cache by hash.
  download(name, url.startsWith('blob:') ? await (await fetch(url)).arrayBuffer() : await getFileBuffer(url.split('/').pop()!))
}
/** A path, a hash or a long name gets a line of its own. */
const isWide = (k: string, v: string) => v.length > 24 || k.length + v.length > 38
const imageName = () => `${slug()}.${(props.item?.fields.ext as string) || 'webp'}`
</script>

<template>
  <aside class="details" :class="{ sheet, expanded, open: !!item }" aria-label="Details">
    <p v-if="!item" class="none">Pick an item to see it here.</p>
    <template v-else>
      <div class="stage" :class="{ text: !!raw }">
        <div v-show="item.render === '3d'" ref="canvasHost" class="canvas" />
        <AnimatedImage v-if="imgSrc" :src="imgSrc" v-bind="imgFrames" />
        <pre v-if="raw" class="code">{{ raw.text ?? `Binary file, ${formatBytes(raw.size)}. Use the download button.` }}</pre>
        <ControlsHelp v-if="hasModel" />
        <i v-if="loading" class="pi pi-spin pi-spinner busy" />
        <p v-if="error" class="err">{{ error }}</p>
        <div class="corner">
          <button type="button" class="btn square quiet expand" :title="expanded ? 'Back beside the grid' : 'Large view'" :aria-label="expanded ? 'Close large view' : 'Large view'" @click="expanded = !expanded">
            <i :class="expanded ? 'pi pi-window-minimize' : 'pi pi-window-maximize'" />
          </button>
          <button v-if="sheet" type="button" class="btn square quiet close" title="Close" aria-label="Close" @click="$emit('close')"><CloseIcon /></button>
        </div>
      </div>
      <div class="body">
        <h2 class="title">{{ item.name }}</h2>
        <div v-if="timeline" class="play">
          <button type="button" class="btn square main" :title="playing ? 'Pause' : 'Play'" :aria-label="playing ? 'Pause' : 'Play'" @click="togglePlay"><i :class="playing ? 'pi pi-pause' : 'pi pi-play'" /></button>
          <Slider :model-value="tlTime" :min="0" :max="timeline.duration" :step="0.05" class="scrub" aria-label="Time" @update:model-value="seek" />
          <span class="time">{{ tlTime.toFixed(1) }} / {{ timeline.duration.toFixed(1) }} s</span>
        </div>
        <div class="buttons">
          <button v-if="wearable" type="button" class="btn wear" :class="worn ? 'lift' : 'main'" @click="wear">{{ worn ? 'Take off' : 'Wear' }}</button>
          <button v-if="isPose" type="button" class="btn lift" @click="usePose">Use as pose</button>
          <CollectionPicker :provider="provider.id" :item-id="item.id" wide />
          <button v-if="downloadOptions.length" type="button" class="btn lift" aria-haspopup="true" @click="downloadMenu?.toggle($event)">
            <i class="pi pi-download" /><span>Download</span><i class="pi pi-chevron-down chev" />
          </button>
          <button type="button" class="btn lift" @click="copyLink"><i class="pi pi-link" />{{ copied ? 'Copied' : 'Copy link' }}</button>
        </div>
        <p v-if="wearNote" class="note">{{ wearNote }}</p>
        <div v-if="hasModel" class="options">
          <div class="toggles">
            <label class="switch-row"><ToggleSwitch v-model="autoRotate" /> Rotate</label>
            <label v-if="canDress" class="switch-row"><ToggleSwitch v-model="showOnPlayer" /> On player</label>
            <label v-if="isPose && look.worn.value.length" class="switch-row" title="Play it wearing your outfit"><ToggleSwitch v-model="emoteInOutfit" /> My outfit</label>
            <label class="switch-row"><ToggleSwitch v-model="wireframe" /> Wireframe</label>
            <label class="switch-row" title="On: turn it to any angle. Off: it stays upright."><ToggleSwitch v-model="freeRotate" /> Free angle</label>
            <label v-if="hasSound" class="switch-row" title="Play the emote's sounds"><ToggleSwitch v-model="sound" /> Sound</label>
          </div>
          <label v-if="states.some((s) => s !== 'idle' && s !== 'main')" class="field"><span>Animation</span><Select v-model="state" :options="stateOptions" option-label="label" option-value="value" class="state" /></label>
          <label v-if="variants.length > 1" class="field"><span>Color</span><Select v-model="variant" :options="variants" class="variant" /></label>
          <label v-if="sides.length > 1" class="field"><span>Worn on</span><Select v-model="side" :options="sides" class="side" /></label>
          <label v-if="dressed && emoteOptions.length" class="field">
            <span>Pose</span>
            <Select v-model="playerEmoteId" :options="emoteOptions" option-label="label" option-value="value" filter show-clear placeholder="Standing" :virtual-scroller-options="{ itemSize: 36 }" class="pose" />
          </label>
        </div>
        <Menu ref="downloadMenu" :model="downloadOptions" popup class="dl-menu">
          <template #item="{ item: option }">
            <a class="dl-item">
              <i :class="option.icon" />
              <span class="dl-text"><span class="dl-label">{{ option.label }}</span><span class="dl-sub">{{ (option as { sub?: string }).sub }}</span></span>
            </a>
          </template>
        </Menu>
        <section v-if="infoRows.length" class="info ours">
          <h3>Added by Asset Viewer</h3>
          <dl>
            <div v-for="[k, v] in infoRows" :key="k" class="pair" :class="{ wide: isWide(k, v) }">
              <dt>{{ k }}</dt>
              <dd>{{ v }}</dd>
            </div>
          </dl>
        </section>
        <section v-if="source?.length || sourceError" class="info theirs">
          <h3>From {{ owner }}</h3>
          <p v-if="sourceError" class="note">These details could not be loaded.</p>
          <template v-for="(g, i) in source" :key="i">
            <h4>{{ g.title }}</h4>
            <dl>
              <div v-for="([k, v], j) in g.rows" :key="j" class="pair" :class="{ wide: isWide(k, v) }">
                <dt>{{ k }}</dt>
                <dd>{{ v }}</dd>
              </div>
            </dl>
          </template>
        </section>
      </div>
    </template>
  </aside>
</template>

<style scoped>
.details { width: var(--av-panel); min-height: 0; overflow-y: auto; border-left: 1px solid var(--av-border); background: var(--av-bg); }
.none { margin: 3rem 1.5rem; color: var(--av-mute); text-align: center; }
/* Its height follows the width of the panel, but leaves room for the buttons on a low window. */
.stage { position: relative; aspect-ratio: 332 / 300; width: 100%; max-height: 60vh; overflow: hidden; background: var(--av-stage); }
.stage .fit { inset: 2.75rem; }
.canvas { position: absolute; inset: 0; cursor: grab; }
.canvas:active { cursor: grabbing; }
.code { position: absolute; inset: 0; margin: 0; padding: 3rem 1.25rem 1rem; overflow: auto; font-size: var(--t-xs); }
.busy { position: absolute; inset: 0; margin: auto; width: 1.5rem; height: 1.5rem; font-size: 1.5rem; color: var(--av-mute); }
.err { position: absolute; inset: 0; margin: 0; padding: 1rem; display: grid; place-items: center; color: var(--p-red-400); font-size: var(--t-sm); overflow-wrap: anywhere; }
.corner { position: absolute; top: 0.6rem; right: 0.6rem; z-index: 2; display: flex; gap: 0.25rem; }
.body { padding: 0.5rem 1.25rem 1.5rem; }
.title { margin: 0 0 0.9rem; font-size: var(--t-xl); font-weight: 500; line-height: 1.2; overflow-wrap: anywhere; }
.buttons { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; }
.buttons .btn { padding: 0 0.6rem; }
.note { margin: 0.6rem 0 0; font-size: var(--t-sm); color: var(--av-mute); }
.play { display: flex; align-items: center; gap: 0.9rem; margin-bottom: 0.75rem; }
.scrub { flex: 1; }
.time { font-variant-numeric: tabular-nums; color: var(--av-mute); font-size: var(--t-sm); white-space: nowrap; }
.options { display: flex; flex-direction: column; gap: 0.6rem; margin-top: 0.9rem; }
.toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 0.1rem 0.5rem; }
.field { display: grid; grid-template-columns: 5.5rem minmax(0, 1fr); align-items: center; gap: 0.5rem; font-size: var(--t-md); }
.field > span { color: var(--av-mute); }
.dl-item { display: flex; align-items: center; gap: 0.75rem; padding: 0.55rem 0.8rem; cursor: pointer; }
.dl-text { display: flex; flex-direction: column; }
.dl-label { font-weight: 500; }
.dl-sub { font-size: var(--t-sm); color: var(--av-mute); }
.info { margin: 1.75rem 0 0; font-size: var(--t-md); }
.info h3 { margin: 0 0 0.6rem; font-size: var(--t-lg); font-weight: 500; }
.info h4 { margin: 1.4rem 0 0.5rem; font-size: var(--t-md); font-weight: 500; color: var(--av-soft); overflow-wrap: anywhere; }
.info h3 + h4 { margin-top: 0; }
.info dl { margin: 0; }
.pair { display: flex; justify-content: space-between; gap: 1rem; padding: 0.6rem 0; border-top: 1px solid var(--av-border); }
.pair.wide { flex-direction: column; gap: 0.2rem; }
.info dt { color: var(--av-mute); flex: none; max-width: 100%; overflow-wrap: anywhere; }
.info dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
.pair.wide dd { text-align: left; }
.details.sheet:not(.open) { display: none; }
.details.sheet { position: fixed; z-index: 20; top: 0; right: 0; bottom: 0; width: min(var(--av-panel), 100%); box-shadow: 0 0 0 100vmax var(--av-veil); }
.details.expanded { position: fixed; inset: 0; z-index: 20; width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) var(--av-panel); border-left: 0; box-shadow: none; overflow: hidden; }
.details.expanded .stage { height: 100%; max-height: none; aspect-ratio: auto; }
.details.expanded .body { overflow-y: auto; padding-top: 1.5rem; border-left: 1px solid var(--av-border); }
@media (max-width: 768px) {
  .details.sheet { width: 100%; box-shadow: none; border-left: 0; }
  .stage { height: 44vh; aspect-ratio: auto; }
  .details.expanded { display: block; }
  .details.expanded .stage { height: 100%; }
}
</style>
