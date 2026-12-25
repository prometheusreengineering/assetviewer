<script setup lang="ts">
import Select from 'primevue/select'
import Slider from 'primevue/slider'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { COLLECTION_PREFIX, useCollections } from '../collections'
import { askText, notify } from '../dialogs'
import { provideMinis } from '../minis'
import { encodeOutfit, outfitSlots, parseOutfit, posesOf, useOutfit, type Outfit } from '../outfit'
import type { ArmorMode, ArmorPiece, CosmeticProvider, Timeline } from '../providers/types'
import { skinName } from '../skin'
import { autoRotate, freeRotate } from '../viewPrefs'
import { Viewer } from '../three/viewer'
import ControlsHelp from './ControlsHelp.vue'
import ItemPicker from './ItemPicker.vue'
import ItemThumb from './ItemThumb.vue'

const props = defineProps<{ provider: CosmeticProvider }>()
const route = useRoute()
const router = useRouter()

const look = useOutfit(props.provider)
const { outfit, emoteId, note, worn } = look
const slots = computed(() => outfitSlots(props.provider))
const emoteOptions = computed(() => posesOf(props.provider).map((e) => ({ label: e.name, value: e.id })))

// A link (?o=cat:id,...&e=emote) wins over the saved outfit, which stays saved until something is changed here.
const fromUrl = typeof route.query.o === 'string' || typeof route.query.e === 'string'
if (fromUrl) look.show(parseOutfit(route.query.o), typeof route.query.e === 'string' && route.query.e ? route.query.e : null)
else {
  // What putting it on took off ("Wear all") is still worth saying.
  const said = note.value
  look.reload()
  note.value = said
}
let touched = false
const query = () => ({ o: encodeOutfit(outfit.value) || undefined, e: emoteId.value || undefined })
const itemIn = (cat: string) => (outfit.value[cat] ? props.provider.itemById?.(outfit.value[cat]!) : undefined)

// The slot being filled: its items are laid out below the player.
const active = ref(slots.value.find((s) => outfit.value[s.id])?.id ?? slots.value[0]?.id ?? '')
const activeSlot = computed(() => slots.value.find((s) => s.id === active.value))

const host = ref<HTMLElement>()
let viewer: Viewer | undefined
const loading = ref(false)
const error = ref('')
const timeline = shallowRef<Timeline>()
const tlTime = ref(0)
const playing = ref(true)
let token = 0

async function rebuild() {
  if (!viewer || !props.provider.dressPlayer) return
  const mine = ++token
  loading.value = true
  error.value = ''
  try {
    const emote = emoteId.value ? props.provider.itemById?.(emoteId.value) : undefined
    const p = props.provider
    const model = await (p.armor ? p.dressPlayer!(worn.value, emote, { armor: armor.value, armorMode: armorMode.value }) : p.dressPlayer!(worn.value, emote))
    if (mine !== token || !viewer) return model.dispose()
    viewer.setModel(model)
    timeline.value = model.timeline
    playing.value = true
  } catch (e) {
    if (mine === token) error.value = String(e)
  } finally {
    if (mine === token) loading.value = false
  }
}

watch([outfit, emoteId], () => {
  touched = true
  router.replace({ query: { ...route.query, ...query() } })
  rebuild()
})
watch(autoRotate, (v) => viewer && (viewer.autoRotate = v))
watch(freeRotate, (v) => viewer?.setFreeRotate(v))

// Slots left out of "Random" (the dice on each row). Stored as exclusions so new slots start included.
const RANDOM_KEY = props.provider.id === 'lunar' ? 'assetviewer.outfit.random' : `assetviewer.outfit.random.${props.provider.id}`
const noRandom = ref(new Set<string>())
try {
  const v = JSON.parse(localStorage.getItem(RANDOM_KEY) ?? '[]')
  if (Array.isArray(v)) noRandom.value = new Set(v.filter((x) => typeof x === 'string'))
} catch {}
function toggleRandom(cat: string) {
  const s = new Set(noRandom.value)
  if (s.has(cat)) s.delete(cat)
  else s.add(cat)
  noRandom.value = s
  try {
    localStorage.setItem(RANDOM_KEY, JSON.stringify([...s]))
  } catch {}
}
async function randomize() {
  // Every included slot gets a random item; excluded slots keep what they have.
  const o: Outfit = { ...outfit.value }
  for (const s of slots.value) {
    if (noRandom.value.has(s.id)) continue
    const list = props.provider.items(s.id).filter((it) => it.render === '3d')
    if (list.length) o[s.id] = list[Math.floor(Math.random() * list.length)]!.id
  }
  // Excluded slots win any conflict.
  await look.setAll(o, Object.keys(o).filter((c) => noRandom.value.has(c)))
}
// Armor (providers with armor rules): stand-in pieces and how they share the player with cosmetics.
const ARMOR_KEY = `assetviewer.outfit.armor.${props.provider.id}`
const PIECES: { id: ArmorPiece; label: string }[] = [
  { id: 'helmet', label: 'Helmet' },
  { id: 'chestplate', label: 'Chestplate' },
  { id: 'leggings', label: 'Leggings' },
  { id: 'boots', label: 'Boots' },
]
const MODES: { label: string; value: ArmorMode }[] = [
  { label: 'Armor hides cosmetics', value: 'armor' },
  { label: 'Cosmetics hide armor', value: 'cosmetics' },
  { label: 'Show both', value: 'both' },
]
const armor = ref<ArmorPiece[]>([])
const armorMode = ref<ArmorMode>('armor')
try {
  const v = JSON.parse(localStorage.getItem(ARMOR_KEY) ?? '{}')
  if (Array.isArray(v.pieces)) armor.value = PIECES.map((p) => p.id).filter((p) => v.pieces.includes(p))
  if (MODES.some((m) => m.value === v.mode)) armorMode.value = v.mode
} catch {}
function toggleArmor(p: ArmorPiece) {
  armor.value = PIECES.map((x) => x.id).filter((x) => (x === p ? !armor.value.includes(p) : armor.value.includes(x)))
}
watch([armor, armorMode], ([pieces, mode]) => {
  try {
    localStorage.setItem(ARMOR_KEY, JSON.stringify({ pieces, mode }))
  } catch {}
  rebuild()
})
/** The outfit as a collection of its own. */
async function saveLook() {
  const name = await askText({ title: 'Save look', icon: 'pi pi-bookmark', message: 'Keeps what the player wears as a collection.', placeholder: 'Collection name', confirmLabel: 'Save' })
  if (!name) return
  const lists = useCollections(props.provider.id)
  const c = lists.create(name)
  for (const it of worn.value) lists.set(c.id, it.id, true)
  router.push(`/${props.provider.id}/${COLLECTION_PREFIX}${c.id}`)
}
const copied = ref(false)
async function copyLink() {
  try {
    // Not the address as it is: a saved outfit isn't in it until it is changed.
    const { href } = router.resolve({ path: route.path, query: query() })
    await navigator.clipboard.writeText(new URL(href, location.href).href)
  } catch {
    return notify('Could not copy the link', 'The browser blocked clipboard access. Copy it from the address bar instead.', 'pi pi-exclamation-triangle')
  }
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}
// The player name changed.
watch(skinName, rebuild)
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

onMounted(() => {
  viewer = new Viewer(host.value!, freeRotate.value)
  viewer.autoRotate = autoRotate.value
  viewer.onFrame = (m) => {
    const tl = m.timeline
    if (tl && Math.abs(tl.time - tlTime.value) >= 0.05) tlTime.value = Math.round(tl.time * 20) / 20
  }
  rebuild()
})
onBeforeUnmount(() => {
  token++
  viewer?.dispose()
  viewer = undefined
  // Someone's link that was only looked at isn't yours.
  if (fromUrl && !touched) look.reload()
  note.value = ''
})

// ---- small previews in the slots ----
const slotsEl = ref<HTMLElement>()
const slotsLayer = ref<HTMLElement>()
provideMinis(slotsEl, slotsLayer)
</script>

<template>
  <div class="outfit">
    <header class="top">
      <h1>Outfit <small class="count">{{ worn.length }} worn</small></h1>
      <div class="actions">
        <Select v-if="emoteOptions.length" :model-value="emoteId" :options="emoteOptions" option-label="label" option-value="value" filter show-clear placeholder="Pose: standing" aria-label="Pose" :virtual-scroller-options="{ itemSize: 34 }" class="pose" @update:model-value="(v: string | null) => look.setEmote(v)" />
        <button type="button" class="btn main" :disabled="noRandom.size >= slots.length" title="Fill every slot whose dice is on with a random item" @click="randomize"><i class="pi pi-sparkles" />Random</button>
        <button type="button" class="btn" :disabled="!worn.length" @click="look.clear()">Clear</button>
        <button type="button" class="btn" :disabled="!worn.length" title="Keep these items as a collection" @click="saveLook"><i class="pi pi-bookmark" />Save look</button>
        <button type="button" class="btn" @click="copyLink"><i class="pi pi-link" />{{ copied ? 'Copied' : 'Copy link' }}</button>
      </div>
    </header>
    <section class="stage">
      <div ref="host" class="canvas" />
      <i v-if="loading" class="pi pi-spin pi-spinner busy" />
      <p v-if="error" class="err">{{ error }}</p>
      <ControlsHelp />
      <div class="controls">
        <template v-if="timeline">
          <button type="button" class="btn square main" :title="playing ? 'Pause' : 'Play'" :aria-label="playing ? 'Pause' : 'Play'" @click="togglePlay"><i :class="playing ? 'pi pi-pause' : 'pi pi-play'" /></button>
          <Slider :model-value="tlTime" :min="0" :max="timeline.duration" :step="0.05" class="scrub" aria-label="Time" @update:model-value="seek" />
        </template>
        <label class="switch-row"><ToggleSwitch v-model="autoRotate" /> Rotate</label>
        <label class="switch-row" title="On: turn it to any angle. Off: it stays upright."><ToggleSwitch v-model="freeRotate" /> Free angle</label>
      </div>
    </section>
    <ItemPicker v-if="activeSlot" class="picker" :provider="provider" :category="activeSlot.id" :label="activeSlot.label" :worn="outfit[activeSlot.id]" @pick="(it) => look.toggle(it)" />
    <aside ref="slotsEl" class="side" aria-label="Slots">
      <div class="inner">
        <div ref="slotsLayer" class="layer" />
        <p v-if="note" class="note"><i class="pi pi-info-circle" /> {{ note }}</p>
        <div v-for="s in slots" :key="s.id" class="slot" :class="{ on: s.id === active }">
          <button type="button" class="open" :aria-pressed="s.id === active" @click="active = s.id">
            <ItemThumb :provider="provider" :item="itemIn(s.id)" :icon="s.icon" class="pic" />
            <span class="what"><span class="item">{{ itemIn(s.id)?.name ?? 'Empty' }}</span><span class="cat">{{ s.label }}</span></span>
          </button>
          <button
            type="button"
            class="btn square quiet dice"
            :class="{ off: noRandom.has(s.id) }"
            :title="noRandom.has(s.id) ? 'Random leaves this slot alone: click to include it' : 'Random fills this slot: click to keep it as it is'"
            :aria-label="`Random fills ${s.label}`"
            :aria-pressed="!noRandom.has(s.id)"
            @click="toggleRandom(s.id)"
          >
            <i class="pi pi-sparkles" />
          </button>
          <button type="button" class="btn square quiet off-btn" :disabled="!outfit[s.id]" title="Take off" :aria-label="`Take off ${s.label}`" @click="look.takeOff(s.id)"><i class="pi pi-times" /></button>
        </div>
        <div v-if="provider.armor" class="armor">
          <h2>Armor</h2>
          <div class="pieces">
            <button
              v-for="p in PIECES"
              :key="p.id"
              type="button"
              class="btn piece"
              :class="{ on: armor.includes(p.id) }"
              :aria-pressed="armor.includes(p.id)"
              :title="`${armor.includes(p.id) ? 'Take off' : 'Wear'} ${p.label.toLowerCase()} (a drawn stand-in, not Minecraft's texture)`"
              @click="toggleArmor(p.id)"
            >
              {{ p.label }}
            </button>
          </div>
          <Select v-model="armorMode" :options="MODES" option-label="label" option-value="value" class="mode" :disabled="!armor.length" aria-label="Armor and cosmetics" title="Essential Mod's setting for cosmetics worn together with armor" />
        </div>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.outfit { grid-row: 1 / -1; grid-column: 1 / -1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 332px; grid-template-rows: auto minmax(0, 1fr) auto; }
.top { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--av-border); }
h1 { margin: 0; font-size: 1.5rem; font-weight: 500; white-space: nowrap; }
h1 small { font-size: 0.9rem; font-weight: 450; color: var(--av-mute); }
.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-left: auto; }
.pose { width: 11rem; }
.stage { position: relative; min-height: 0; }
.canvas { position: absolute; inset: 0 0 3.2rem; cursor: grab; }
.canvas:active { cursor: grabbing; }
.stage :deep(.help) { bottom: 1rem; }
.busy { position: absolute; top: 1rem; right: 1rem; font-size: 1.3rem; color: var(--av-mute); }
.err { position: absolute; top: 0; left: 1rem; color: var(--p-red-400); }
.controls { position: absolute; left: 1rem; right: 3rem; bottom: 0.4rem; display: flex; flex-wrap: wrap; gap: 0 1.25rem; align-items: center; justify-content: center; }
.scrub { width: 11rem; }
.side { grid-column: 2; grid-row: 1 / -1; min-height: 0; overflow-y: auto; border-left: 1px solid var(--av-border); }
.inner { position: relative; }
.layer { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
.slot { position: relative; display: flex; align-items: center; padding-right: 0.4rem; border-bottom: 1px solid var(--av-border); }
.slot.on { background: var(--av-card); }
.slot.on::after { content: ''; position: absolute; inset: 0; border: 2px solid var(--p-primary-color); pointer-events: none; }
.open { flex: 1; min-width: 0; display: flex; align-items: center; gap: 0.9rem; padding: 0.35rem 0.9rem; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.open:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -2px; }
.pic { width: 58px; height: 56px; font-size: 1rem; }
.what { display: flex; flex-direction: column; min-width: 0; }
.item { font-weight: 500; font-size: 0.9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cat { font-size: 0.8rem; color: var(--av-mute); }
.dice, .off-btn { width: 2.1rem; height: 2.1rem; }
.dice { color: var(--p-primary-color); }
.dice.off { color: var(--av-mute); opacity: 0.45; }
.off-btn:disabled { visibility: hidden; }
.note { margin: 0; padding: 0.8rem 1rem; font-size: 0.85rem; color: var(--av-soft); background: var(--av-card); border-bottom: 1px solid var(--av-border); }
.armor { padding: 1rem; }
.armor h2 { margin: 0 0 0.6rem; font-size: 0.85rem; font-weight: 500; color: var(--av-mute); }
.pieces { display: grid; grid-template-columns: 1fr 1fr; gap: 0.4rem; margin-bottom: 0.5rem; }
.mode { width: 100%; }
@media (max-width: 1100px) {
  .outfit { grid-template-columns: minmax(0, 1fr) 270px; }
}
@media (max-width: 768px) {
  .outfit { display: block; overflow-y: auto; }
  .actions { margin-left: 0; }
  .stage { height: 52vh; }
  .side { overflow: visible; border-left: 0; }
}
</style>
