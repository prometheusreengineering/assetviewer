<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { CosmeticItem, CosmeticProvider } from '../providers/types'
import { lazy, whenIdle } from '../lazy'
import { ModelCache } from '../modelCache'
import { skinName } from '../skin'
import { SharedRenderer } from '../three/sharedRenderer'
import { autoRotate } from '../viewPrefs'
import { rem, useVirtualRows } from '../virtualRows'
import { GRID } from './gridContext'
import CollectionPanel from './CollectionPanel.vue'
import CosmeticCard from './CosmeticCard.vue'
import CosmeticList from './CosmeticList.vue'

// The windows are fetched once the grid is up, or right away when a link opens one.
const CosmeticModal = defineAsyncComponent(lazy(() => import('./CosmeticModal.vue')))
const CompareDialog = defineAsyncComponent(lazy(() => import('./CompareDialog.vue')))

// selected: ids ticked; passes: scope ids passing the filter (scope = the selection if any, else all), null = no filter.
const props = defineProps<{ provider: CosmeticProvider; items: CosmeticItem[]; cols: number; view?: 'grid' | 'list'; selected: Set<string>; passes: Set<string> | null }>()
defineEmits<{ select: [id: string] }>()
const route = useRoute()
const router = useRouter()

const container = ref<HTMLElement>()
const layer = ref<HTMLElement>()
const renderer = new SharedRenderer()
const models = new ModelCache()

// ---- layout: worked out here rather than measured, so only the rows in view are mounted ----
const PAD = 16
const GAP = 12
/** Height of a card's name line (see CosmeticCard's .name). */
const NAME_REM = 2.25
const nameHeight = NAME_REM * rem()
const cardWidth = computed(() => Math.max(1, (rows.width.value - 2 * PAD - GAP * (props.cols - 1)) / props.cols))
const cardHeight = computed(() => cardWidth.value + nameHeight)
const rowCount = computed(() => Math.ceil(props.items.length / props.cols))
const rows = useVirtualRows(container, { rows: () => rowCount.value, height: () => cardHeight.value + GAP, before: PAD })
const from = computed(() => rows.first.value * props.cols)
const shown = computed(() => (props.view === 'list' ? [] : props.items.slice(from.value, rows.last.value * props.cols)))
const fullHeight = computed(() => `${2 * PAD + Math.max(0, rowCount.value * (cardHeight.value + GAP) - GAP)}px`)
const gridStyle = computed(() => ({
  height: fullHeight.value,
  paddingTop: `${PAD + rows.first.value * (cardHeight.value + GAP)}px`,
  gridTemplateColumns: `repeat(${props.cols}, minmax(0, 1fr))`,
  gridAutoRows: `${cardHeight.value}px`,
}))
/** The preview inside the card's 1px border, in the scrolled content. */
function place(index: number) {
  const size = cardWidth.value - 2
  return {
    x: PAD + (index % props.cols) * (cardWidth.value + GAP) + 1,
    y: PAD + Math.floor(index / props.cols) * (cardHeight.value + GAP) + 1,
    width: size,
    height: size,
  }
}
// Zooming (or resizing) keeps the same items in view.
watch([() => props.cols, cardHeight], ([, height], [cols, before]) => {
  const top = container.value?.scrollTop ?? 0
  if (!top || props.view === 'list') return
  const item = Math.floor(Math.max(0, top - PAD) / (before + GAP)) * cols
  nextTick(() => container.value && (container.value.scrollTop = PAD + Math.floor(item / props.cols) * (height + GAP)))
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
// The open item lives in the URL (?item=id) so a link opens it directly.
const opened = computed<CosmeticItem | null>(() => {
  const id = route.query.item
  if (typeof id !== 'string') return null
  return props.provider.itemById?.(id) ?? props.items.find((it) => it.id === id) ?? null
})
const openItem = (it: CosmeticItem) => router.replace({ query: { ...route.query, item: it.id } })
function close() {
  const { item: _, ...rest } = route.query
  router.replace({ query: rest })
}

// The open comparison is in the URL (?cmp=id,id); ProviderView's selection bar starts it.
const lookup = (id: string) => props.provider.itemById?.(id) ?? props.items.find((it) => it.id === id)
const cmpItems = computed(() =>
  typeof route.query.cmp === 'string' ? route.query.cmp.split(',').map(lookup).filter((it): it is CosmeticItem => !!it) : [],
)
function closeCompare() {
  const { cmp: _, ...rest } = route.query
  router.replace({ query: rest })
}

// Mounted from the first use on (they animate their own closing).
const usedModal = ref(false)
const usedCompare = ref(false)
watch(opened, (it) => it && (usedModal.value = true), { immediate: true })
watch(cmpItems, (list) => list.length > 1 && (usedCompare.value = true), { immediate: true })

// The window covers the grid: no point in animating behind it (a pinned one leaves the grid usable).
const pinned = ref(false)
watch([opened, cmpItems, pinned], () => renderer.setPaused((!!opened.value && !pinned.value) || cmpItems.value.length > 1), { immediate: true })

// Gray: unselected while a selection exists; or in the scope (selected, or everything when nothing is selected) but failing the filter.
const grayOf = (id: string) =>
  props.selected.size > 0 ? !props.selected.has(id) || (!!props.passes && !props.passes.has(id)) : !!props.passes && !props.passes.has(id)

onMounted(() => {
  renderer.attach(container.value!, layer.value!)
  whenIdle(() => {
    void import('./CosmeticModal.vue').catch(() => {})
    void import('./CompareDialog.vue').catch(() => {})
  })
})
onBeforeUnmount(() => {
  models.close()
  renderer.detach()
})
</script>

<template>
  <div ref="container" class="grid-wrap">
    <!-- SharedRenderer's canvas goes in here. -->
    <div v-show="view !== 'list'" ref="layer" class="layer" :style="{ height: fullHeight }" />
    <CosmeticList v-if="view === 'list'" :items="items" :selected="selected" :gray-of="grayOf" :scroller="container" @open="openItem" @select="(id) => $emit('select', id)" />
    <div v-else class="grid" :style="gridStyle">
      <CosmeticCard
        v-for="(it, i) in shown"
        :key="it.id"
        :index="from + i"
        :provider="provider"
        :item="it"
        :selected="selected.has(it.id)"
        :gray="grayOf(it.id)"
        :selecting="selected.size > 0"
        @open="openItem(it)"
        @select="$emit('select', it.id)"
      />
    </div>
  </div>
  <CompareDialog v-if="usedCompare" :provider="provider" :items="cmpItems" :visible="cmpItems.length > 1" @close="closeCompare" />
  <CosmeticModal v-if="usedModal" :provider="provider" :item="opened" @close="close" @pin="(v: boolean) => (pinned = v)" />
  <CollectionPanel ref="panel" :provider="provider.id" @open="(id) => (panelFor = id)" />
</template>

<style scoped>
.grid-wrap { position: relative; flex: 1; overflow: auto; }
.layer { position: absolute; top: 0; left: 0; width: 100%; z-index: 2; overflow: hidden; pointer-events: none; }
.grid { padding: 16px; display: grid; gap: 12px; align-content: start; }
</style>
