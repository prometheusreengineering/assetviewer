<script lang="ts">
import { createQueue } from '../queue'

const queue = createQueue(6)
</script>

<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useCollections } from '../collections'
import BookmarkButton from './BookmarkButton.vue'
import AnimatedImage from './AnimatedImage.vue'
import { saveData } from '../lazy'
import { useOutfit } from '../outfit'
import { GRID } from './gridContext'
import type { CosmeticItem, CosmeticProvider, LoadedModel } from '../providers/types'
import type { Slot } from '../three/sharedRenderer'

// The grid only mounts cards in or near the view, so a card loads its preview at once and drops it when it unmounts.

// selected: ticked; gray: faded (unselected while a selection exists, or selected but filtered out); selecting: a selection exists.
// opened: shown in the details panel; live: draw the model of an item that has an icon too (a page of emotes).
// about: what the page itself doesn't say about the item (its client, its category).
// brief: the page says it all, so there is one line, with what little is left beside the name.
// plain: a card to pick from, without a checkbox and bookmark.
const props = defineProps<{ provider: CosmeticProvider; item: CosmeticItem; index?: number; selected?: boolean; gray?: boolean; selecting?: boolean; opened?: boolean; live?: boolean; plain?: boolean; about?: string; brief?: boolean }>()
defineEmits<{ open: []; select: [] }>()

const grid = inject(GRID)!
const el = ref<HTMLElement>()
const imgSrc = ref('')
const frames = ref<{ frameW?: number; frameH?: number; frametimeMs: number }>()
const ext = props.item.render === 'file' ? (props.item.fields.ext as string | undefined) : undefined
const state = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
// Saved items show their bookmark without hovering.
const saved = computed(() => useCollections(props.provider.id).of(props.item.id).length > 0)
const worn = computed(() => useOutfit(props.provider).wornIds.value.has(props.item.id))
// An emote says how long it is once it plays.
const seconds = ref(0)
const info = computed(() => [props.about, seconds.value && `${seconds.value.toFixed(1)} s`].filter(Boolean).join(' · '))
const drawn = ref(false)

let slot: Slot | undefined
let alive = true
let model: LoadedModel | undefined

async function activate() {
  if (state.value !== 'idle') return
  state.value = 'loading'
  // Some 3D items (emotes) have an icon or just their name on the card; on a page of their own they play over it.
  const plays = !!props.live && props.item.render === '3d' && !!props.item.thumb && !saveData()
  try {
    if (props.item.render === 'file' || props.item.thumb === 'none') state.value = 'ready'
    else if (props.item.render === 'image' || props.item.thumb === 'image') {
      frames.value = props.item.fields.animated ? await props.provider.imageFrames?.(props.item) : undefined
      imgSrc.value = await props.provider.imageUrl(props.item)
      state.value = 'ready'
    } else return await draw()
  } catch (e) {
    console.warn(props.item.name, e)
    if (!plays) state.value = 'error'
  }
  // Without a model the icon stays; the details panel says what is wrong with it.
  if (plays && alive) await draw().catch((e) => console.warn(props.item.name, e))
}

async function draw() {
  const loaded =
    grid.models.take(props.item.id) ??
    (await queue(async () => (alive ? props.provider.loadModel(props.item) : undefined), () => (alive ? grid.distance(props.index ?? 0) : 0)))
  if (!loaded) return
  // Scrolled away meanwhile; it may well come back.
  if (!alive) return grid.models.keep(props.item.id, loaded)
  model = loaded
  slot = { el: el.value!, place: props.index === undefined ? undefined : () => grid.place(props.index!), object: loaded.object, tick: loaded.tick, still: loaded.still, gray: props.gray }
  void grid.renderer.add(slot)
  seconds.value = loaded.timeline?.duration ?? 0
  drawn.value = true
  state.value = 'ready'
}

// 3D previews are drawn by the shared canvas, so the gray state is passed to its slot.
watch(
  () => props.gray,
  (g) => {
    if (!slot) return
    slot.gray = g
    grid.renderer.invalidate()
  },
)

onMounted(activate)
onBeforeUnmount(() => {
  alive = false
  if (slot) grid.renderer.remove(slot)
  if (model) grid.models.keep(props.item.id, model)
})
</script>

<template>
  <div
    class="card"
    :class="{ selected, gray, saved, opened, plain, brief }"
    tabindex="0"
    role="button"
    :aria-label="item.name"
    @click="$emit('open')"
    @keydown.enter.self="$emit('open')"
    @keydown.space.self.prevent="$emit('open')"
  >
    <div ref="el" class="view">
      <AnimatedImage v-if="imgSrc && !drawn" :src="imgSrc" v-bind="frames" @error="state = 'error'" />
      <div v-else-if="item.render === 'file'" class="filetile"><i class="pi pi-file" /><span>{{ ext || 'file' }}</span></div>
      <div v-else-if="item.thumb === 'none' && !drawn" class="filetile"><i class="pi pi-video" /><span>3D</span></div>
      <i v-if="state === 'loading'" class="pi pi-spin pi-spinner" />
      <i v-else-if="state === 'error'" class="pi pi-exclamation-triangle" title="Failed to load" />
    </div>
    <div class="text">
      <div class="head"><div class="name" :title="item.name">{{ item.name }}</div><span v-if="worn && !plain" class="worn">Worn</span></div>
      <div v-if="!plain" class="sub">{{ info }}</div>
    </div>
    <template v-if="!plain">
      <div class="pick" :class="{ show: selecting || selected }" @click.stop>
        <input type="checkbox" class="tick" :checked="!!selected" :title="selected ? 'Deselect' : 'Select'" :aria-label="`Select ${item.name}`" @change="$emit('select')" />
      </div>
      <div class="coll" :class="{ show: saved || grid.panelFor.value === item.id }" @click.stop>
        <BookmarkButton :provider="provider.id" :item-id="item.id" @click="(e: Event) => grid.openPanel(e, item.id)" />
      </div>
    </template>
  </div>
</template>

<style scoped>
/* Cells of one sheet, parted by hairlines. */
.card { position: relative; border-right: 1px solid var(--av-border); border-bottom: 1px solid var(--av-border); cursor: pointer; overflow: hidden; contain: strict; container-type: size; }
/* The models are drawn under the cards, so this must let them through. */
.card:hover, .card.opened, .card.selected { background: color-mix(in srgb, var(--av-mute) 12%, transparent); }
/* Drawn over the cell, so it takes no space. */
.card::after { content: ''; position: absolute; inset: 0; border: 2px solid transparent; pointer-events: none; z-index: 4; }
.card.opened::after { border-color: var(--p-primary-color); }
/* States while a selection exists: selected = outlined; gray = faded; selected but filtered out = gray with a dashed outline. */
.card.selected::after { border: 1px solid var(--p-primary-color); }
.card.selected.opened::after { border-width: 2px; }
.card.selected.gray::after { border-style: dashed; }
.card.gray .view, .card.gray .name, .card.gray .sub { filter: grayscale(1) opacity(0.5); }
.card:focus-visible { outline: 0; }
.card:focus-visible::after { border: 2px solid var(--p-primary-color); }
.pick { position: absolute; top: 0.6rem; left: 0.6rem; z-index: 3; opacity: 0.45; transition: opacity 0.15s; }
.coll { position: absolute; top: 0.25rem; right: 0.25rem; z-index: 3; opacity: 0.45; transition: opacity 0.15s; }
.card:hover .coll, .coll.show, .card:hover .pick, .pick.show { opacity: 1; }
/* Readable over a bright model. */
.coll :deep(.mark) { background: color-mix(in srgb, var(--av-bg) 55%, transparent); }
.coll :deep(.mark:hover) { background: var(--av-hover); }
/* On small cards the two would lie over most of the model, so they wait to be pointed at. */
@container (max-width: 130px) {
  .pick { top: 0.35rem; left: 0.35rem; }
  .coll { top: 0.15rem; right: 0.15rem; }
  .coll :deep(.mark) { min-width: 1.6rem; height: 1.6rem; padding: 0 0.3rem; }
  @media (hover: hover) { .card:not(:hover, :focus-within) :is(.pick, .coll):not(.show) { opacity: 0; } }
}
/* Keyboard users tab onto these, and touch screens have no hover to reveal them. */
.card:focus-within .pick, .card:focus-within .coll { opacity: 1; }
@media (hover: none) { .pick, .coll { opacity: 1; } }
.view { position: relative; aspect-ratio: 1; display: grid; place-items: center; overflow: hidden; }
.view .fit { inset: 14%; }
.view .pi-spinner, .view .pi-exclamation-triangle { grid-area: 1 / 1; color: var(--av-mute); }
.filetile { display: grid; place-items: center; gap: 0.25rem; color: var(--av-mute); font-size: var(--t-sm); }
.filetile .pi { font-size: 2.2rem; }
/* CardGrid counts on these heights (NAME_REM, BRIEF_REM, PLAIN_REM). */
.head { display: flex; padding: 0 0.8rem; }
.name { flex: 1; min-width: 0; height: 1.4rem; line-height: 1.4rem; font-size: var(--t-md); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sub { height: 1.7rem; line-height: 1.2rem; padding: 0 0.8rem; font-size: var(--t-sm); color: var(--av-mute); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* A long name is cut short before this is. */
.worn { flex: none; padding-left: 0.6rem; line-height: 1.4rem; font-size: var(--t-sm); color: var(--p-primary-color); }
.brief .text { display: flex; align-items: center; height: 2.6rem; padding-bottom: 0.3rem; }
.brief .head { flex: 1; min-width: 0; }
.brief .sub { flex: none; height: auto; padding-left: 0; }
.brief .sub:empty { display: none; }
.plain .name { height: 1.9rem; font-size: var(--t-sm); text-align: center; }
</style>
