<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import type { CosmeticItem, CosmeticProvider } from '../providers/types'
import { ModelCache } from '../modelCache'
import { skinName } from '../skin'
import { SharedRenderer } from '../three/sharedRenderer'
import { autoRotate } from '../viewPrefs'
import { rem, useVirtualRows } from '../virtualRows'
import { GRID } from './gridContext'
import CollectionPanel from './CollectionPanel.vue'
import CosmeticCard from './CosmeticCard.vue'

// The cards and the canvas their models are drawn on. `list`: something else (the slot) is shown in the same scroller.
const props = defineProps<{
  provider: CosmeticProvider
  items: CosmeticItem[]
  cols: number
  selected?: Set<string>
  grayOf?: (id: string) => boolean
  aboutOf?: (item: CosmeticItem) => string
  opened?: string
  live?: boolean
  plain?: boolean
  brief?: boolean
  list?: boolean
  paused?: boolean
}>()
defineEmits<{ open: [item: CosmeticItem]; select: [id: string] }>()

const container = ref<HTMLElement>()
const layer = ref<HTMLElement>()
const renderer = new SharedRenderer()
const models = new ModelCache()

// ---- layout: worked out here rather than measured, so only the rows in view are mounted ----
/** Height of the lines under a card's preview (see CosmeticCard). */
const NAME_REM = 3.1
const BRIEF_REM = 2.6
const PLAIN_REM = 1.9
/** The hairline on a card's right and bottom. */
const LINE = 1
const nameHeight = computed(() => (props.plain ? PLAIN_REM : props.brief ? BRIEF_REM : NAME_REM) * rem())
const cardWidth = computed(() => Math.max(1, rows.width.value / props.cols))
const cardHeight = computed(() => cardWidth.value + nameHeight.value)
const rowCount = computed(() => Math.ceil(props.items.length / props.cols))
const rows = useVirtualRows(container, { rows: () => rowCount.value, height: () => cardHeight.value, before: 0 })
const from = computed(() => rows.first.value * props.cols)
const shown = computed(() => (props.list ? [] : props.items.slice(from.value, rows.last.value * props.cols)))
const fullHeight = computed(() => `${rowCount.value * cardHeight.value}px`)
const gridStyle = computed(() => ({
  height: fullHeight.value,
  paddingTop: `${rows.first.value * cardHeight.value}px`,
  gridTemplateColumns: `repeat(${props.cols}, minmax(0, 1fr))`,
  gridAutoRows: `${cardHeight.value}px`,
}))
/** The preview inside the card, in the scrolled content. */
function place(index: number) {
  const size = cardWidth.value - LINE
  return { x: (index % props.cols) * cardWidth.value, y: Math.floor(index / props.cols) * cardHeight.value, width: size, height: size }
}
// Zooming (or resizing) keeps the same items in view.
watch([() => props.cols, cardHeight], ([, height], [cols, before]) => {
  const top = container.value?.scrollTop ?? 0
  if (!top || props.list) return
  const item = Math.floor(top / before) * cols
  nextTick(() => container.value && (container.value.scrollTop = Math.floor(item / props.cols) * height))
})
watch([shown, gridStyle, autoRotate], () => renderer.invalidate(), { flush: 'post' })

// One panel for all cards' bookmarks.
const panel = ref<InstanceType<typeof CollectionPanel>>()
const panelFor = ref<string | null>(null)
provide(GRID, {
  renderer,
  models,
  place,
  distance: (i) => Math.abs(place(i).y + cardWidth.value / 2 - rows.top.value - rows.height.value / 2),
  openPanel: (e, id) => panel.value?.toggle(e, id),
  panelFor,
})
// A few previews are drawn with the viewer's skin.
watch(skinName, () => models.clear())
watch(() => props.paused, (p) => renderer.setPaused(!!p), { immediate: true })

onMounted(() => renderer.attach(container.value!, layer.value!))
onBeforeUnmount(() => {
  models.close()
  renderer.detach()
})
</script>

<template>
  <div ref="container" class="grid-wrap">
    <!-- SharedRenderer's canvas goes in here, under the cards: their buttons lie over the models. -->
    <div v-show="!list" ref="layer" class="layer" :style="{ height: fullHeight }" />
    <slot v-if="list" :scroller="container" />
    <div v-else class="grid" :style="gridStyle">
      <CosmeticCard
        v-for="(it, i) in shown"
        :key="it.id"
        :index="from + i"
        :provider="provider"
        :item="it"
        :selected="selected?.has(it.id)"
        :gray="grayOf?.(it.id) ?? false"
        :selecting="!!selected?.size"
        :opened="opened === it.id"
        :live="live"
        :plain="plain"
        :brief="brief"
        :about="aboutOf?.(it)"
        @open="$emit('open', it)"
        @select="$emit('select', it.id)"
      />
    </div>
    <CollectionPanel v-if="!plain" ref="panel" :provider="provider.id" @open="(id) => (panelFor = id)" />
  </div>
</template>

<style scoped>
.grid-wrap { position: relative; min-height: 0; overflow: auto; }
.layer { position: absolute; top: 0; left: 0; width: 100%; z-index: 0; overflow: hidden; pointer-events: none; }
.grid { display: grid; align-content: start; }
</style>
