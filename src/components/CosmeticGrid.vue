<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { CosmeticItem, CosmeticProvider } from '../providers/types'
import { lazy, whenIdle } from '../lazy'
import { poseCategory, useOutfit } from '../outfit'
import { COLLECTION_PREFIX } from '../collections'
import { useWide } from '../wide'
import CardGrid from './CardGrid.vue'
import CosmeticList from './CosmeticList.vue'

// Fetched once the grid is up, or right away when a link opens one.
const DetailsPanel = defineAsyncComponent(lazy(() => import('./DetailsPanel.vue')))
const CompareView = defineAsyncComponent(lazy(() => import('./CompareView.vue')))

// selected: ids ticked; passes: scope ids passing the filter (scope = the selection if any, else all), null = no filter.
const props = defineProps<{ provider: CosmeticProvider; items: CosmeticItem[]; cols: number; view?: 'grid' | 'list'; selected: Set<string>; passes: Set<string> | null }>()
defineEmits<{ select: [id: string] }>()
const route = useRoute()
const router = useRouter()
const wide = useWide()

// The open item lives in the URL (?item=id) so a link opens it directly.
const lookup = (id: string) => props.provider.itemById?.(id) ?? props.items.find((it) => it.id === id)
const linked = computed<CosmeticItem | null>(() => (typeof route.query.item === 'string' ? (lookup(route.query.item) ?? null) : null))
// The panel beside the grid is never empty: it starts with the page's first item (which a search may hide later).
const first = ref<string>()
watch(
  () => props.items[0]?.id,
  (id) => (first.value ??= id),
  { immediate: true },
)
const opened = computed(() => linked.value ?? (wide.value && first.value ? (lookup(first.value) ?? null) : null))
const openItem = (it: CosmeticItem) => router.replace({ query: { ...route.query, item: it.id } })
function close() {
  const { item: _, ...rest } = route.query
  router.replace({ query: rest })
}

// The open comparison is in the URL (?cmp=id,id); the selection bar starts it.
const cmpItems = computed(() =>
  typeof route.query.cmp === 'string' ? route.query.cmp.split(',').map(lookup).filter((it): it is CosmeticItem => !!it) : [],
)
const comparing = computed(() => cmpItems.value.length > 1)
function setCompare(items: CosmeticItem[]) {
  const { cmp: _, ...rest } = route.query
  router.replace({ query: items.length > 1 ? { ...rest, cmp: items.map((it) => it.id).join(',') } : rest })
}

// Mounted from the first use on.
const usedPanel = ref(false)
watch([opened, wide], () => (usedPanel.value ||= wide.value || !!opened.value), { immediate: true })

// Something lies over the grid: no point in animating behind it.
const expanded = ref(false)
const covered = computed(() => comparing.value || (!!opened.value && (expanded.value || !wide.value)))

// Gray: unselected while a selection exists; or in the scope (selected, or everything when nothing is selected) but failing the filter.
const grayOf = (id: string) =>
  props.selected.size > 0 ? !props.selected.has(id) || (!!props.passes && !props.passes.has(id)) : !!props.passes && !props.passes.has(id)
// Below a card's name, what the page it is on leaves open: the client among all providers, the category where they mix.
const mixed = computed(() => route.params.category === 'everything' || String(route.params.category).startsWith(COLLECTION_PREFIX))
const aboutOf = (it: CosmeticItem) => [it.fields.provider, mixed.value && it.fields.category].filter(Boolean).join(' · ')
const worn = computed(() => useOutfit(props.provider).wornIds.value)
// A page of emotes plays them on their cards.
const live = computed(() => !!props.provider.dressPlayer && !!route.params.category && route.params.category === poseCategory(props.provider))

onMounted(() => {
  whenIdle(() => {
    void import('./DetailsPanel.vue').catch(() => {})
    void import('./CompareView.vue').catch(() => {})
  })
})
</script>

<template>
  <CardGrid
    class="cards"
    :provider="provider"
    :items="items"
    :cols="cols"
    :selected="selected"
    :gray-of="grayOf"
    :about-of="aboutOf"
    :opened="opened?.id"
    :live="live"
    :list="view === 'list'"
    :paused="covered"
    @open="openItem"
    @select="(id) => $emit('select', id)"
  >
    <template #default="{ scroller }">
      <CosmeticList :items="items" :selected="selected" :gray-of="grayOf" :worn="worn" :clients="!!provider.sources" :opened="opened?.id" :scroller="scroller" @open="openItem" @select="(id) => $emit('select', id)" />
    </template>
  </CardGrid>
  <DetailsPanel v-if="usedPanel && !comparing" class="panel" :provider="provider" :item="opened" :sheet="!wide" @close="close" @expand="(v: boolean) => (expanded = v)" />
  <CompareView v-if="comparing" class="compare" :provider="provider" :items="cmpItems" @close="setCompare([])" @remove="(id: string) => setCompare(cmpItems.filter((it) => it.id !== id))" />
</template>

<style scoped>
/* Places in ProviderView's .main: header, cards and selection bar in one column, the panel beside all three. */
.cards { grid-column: 1; grid-row: 2; }
.panel { grid-column: 2; grid-row: 1 / -1; }
.compare { position: absolute; inset: 0; z-index: 10; }
</style>
