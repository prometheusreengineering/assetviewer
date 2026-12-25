<script setup lang="ts">
import Menu from 'primevue/menu'
import Popover from 'primevue/popover'
import Message from 'primevue/message'
import ProgressSpinner from 'primevue/progressspinner'
import Slider from 'primevue/slider'
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Grid, loadGrid } from '../components/grid'
import GridPlaceholder from '../components/GridPlaceholder.vue'
import FilterBar from '../components/FilterBar.vue'
import SelectButton from 'primevue/selectbutton'
import ToggleSwitch from 'primevue/toggleswitch'
import { autoRotate } from '../viewPrefs'
import HomeView from '../components/HomeView.vue'
import ProviderSwitch from '../components/ProviderSwitch.vue'
import SideControls from '../components/SideControls.vue'
import ExportButton from '../components/ExportButton.vue'
import ItemThumb from '../components/ItemThumb.vue'
import SelectionTray from '../components/SelectionTray.vue'
import SiteInfo from '../components/SiteInfo.vue'
import { provideMinis } from '../minis'
import { useOutfit } from '../outfit'
import { skinName } from '../skin'
import { applyView, decodeRules, decodeSorts, encodeRules, encodeSorts, mergeFields, type Rule, type SortKey } from '../filtering'
import { lazy, saveData, whenIdle } from '../lazy'
import { needProvider, providers } from '../providers'
import { PROVIDERS } from '../providers/meta'
import { stats } from '../stats'
import { COLLECTION_PREFIX, FAV, useCollections } from '../collections'
import { askConfirm, askText, notify } from '../dialogs'
import { clearSelection, MAX_COMPARE, selection, setSelection, toggleSelected } from '../selection'
import type { CategoryDef, CosmeticItem, FieldDef } from '../providers/types'

const LocalSetup = defineAsyncComponent(lazy(() => import('../components/LocalSetup.vue')))
const OutfitBuilder = defineAsyncComponent(lazy(() => import('../components/OutfitBuilder.vue')))

const props = defineProps<{ provider: string; category?: string }>()
const router = useRouter()
const route = useRoute()
const provider = computed(() => providers[props.provider]!)
// Only a provider that reads the viewer's own files can turn out to need a setup page first.
const local = computed(() => !!PROVIDERS[props.provider]?.local)

const ready = ref(false)
const error = ref('')
const categories = ref<CategoryDef[]>([])
// Bumped when a provider's data source changes (Essential: the viewer connected their folder).
const reloadKey = ref(0)
const needsSetup = ref(false)

async function load(stale: () => boolean) {
  ready.value = false
  error.value = ''
  // Until this provider has loaded, the footer mustn't keep showing the previous one's numbers.
  stats.value = undefined
  if (!provider.value.available) return
  if (props.category === 'all-files') router.replace(`/${props.provider}/everything`)
  if (!props.category) router.replace(`/${props.provider}/home`)
  try {
    const p = await needProvider(props.provider)
    await p.load()
    if (stale()) return
    needsSetup.value = !!provider.value.setup?.needed()
    categories.value = provider.value.categories()
    // The files behind it may be other ones now.
    useOutfit(provider.value).reload()
    const st = provider.value.stats?.()
    stats.value = st && !needsSetup.value ? { name: provider.value.name, ...st } : undefined
    ready.value = true
  } catch (e) {
    if (!stale()) error.value = String(e)
  }
}
watch(
  [() => props.provider, reloadKey],
  (_now, _before, onCleanup) => {
    let stale = false
    onCleanup(() => (stale = true))
    void load(() => stale)
  },
  { immediate: true },
)

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`
const isOutfit = computed(() => props.category === 'outfit')
// Pages that are not an item grid.
const isHome = computed(() => props.category === 'home')
const isTool = computed(() => isOutfit.value || isHome.value)
// An item page needs the grid's code: asked for along with the data, not after it.
watch(isTool, (tool) => void (tool || loadGrid().catch(() => {})), { immediate: true })
watch(
  ready,
  (r) =>
    r &&
    whenIdle(() => {
      void loadGrid().catch(() => {})
      void import('../components/OutfitBuilder.vue').catch(() => {})
    }),
)
const collections = computed(() => useCollections(props.provider))
const collection = computed(() => (props.category?.startsWith(COLLECTION_PREFIX) ? collections.value.get(props.category.slice(COLLECTION_PREFIX.length)) : undefined))
// Tab title: the page you're on, then the app.
watchEffect(() => {
  const c = props.category
  const label = c === 'home' || !c ? '' : c === 'outfit' ? 'Outfit' : collection.value?.name ?? categories.value.find((x) => x.id === c)?.label ?? ''
  const name = provider.value.name
  document.title = label ? `${label} · ${name} · Asset Viewer` : provider.value.available ? `Asset Viewer – ${name} cosmetics viewer` : `${name} · Asset Viewer`
  // Rendering crawlers read the description per page too.
  document.querySelector('meta[name="description"]')?.setAttribute('content', `${label ? `${label}: browse` : 'Browse'}, preview in 3D, try on and download ${name} cosmetics. Unofficial Minecraft cosmetics viewer.`)
})

const search = ref('')
// What the grid is searched for: a moment behind the input, so fast typing never waits for the results.
const query = ref('')
const SEARCH_DELAY = 30
const URL_DELAY = 250
let searchTimer: ReturnType<typeof setTimeout> | undefined
let urlTimer: ReturnType<typeof setTimeout> | undefined
watch(search, (v) => {
  clearTimeout(searchTimer)
  if (v !== query.value) searchTimer = setTimeout(() => (query.value = v), SEARCH_DELAY)
})
onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  clearTimeout(urlTimer)
})
/** Only what is in some collection (?sv=1). */
const onlySaved = ref(false)
// Grid of cards or a compact list; remembered across categories.
const VIEWS = [
  { value: 'grid', icon: 'pi pi-th-large', title: 'Grid view' },
  { value: 'list', icon: 'pi pi-list', title: 'List view' },
]
const view = ref<'grid' | 'list'>('grid')
try {
  if (localStorage.getItem('assetviewer.view') === 'list') view.value = 'list'
} catch {}
watch(view, (v) => {
  try {
    localStorage.setItem('assetviewer.view', v)
  } catch {}
})

const rules = ref<Rule[]>([])
const sorts = ref<SortKey[]>([])

const dimVersion = ref(0)
const measuring = ref<{ done: number; total: number }>()
let abort: AbortController | undefined
function cancelMeasure() {
  abort?.abort()
  abort = undefined
  measuring.value = undefined
}
onBeforeUnmount(cancelMeasure)
// The last sort is remembered per category.
const sortKey = () => `assetviewer.sort.${props.provider}.${props.category}`
function loadSort(): SortKey[] {
  try {
    const v = JSON.parse(localStorage.getItem(sortKey()) ?? '[]')
    return Array.isArray(v) ? v.filter((s) => typeof s?.field === 'string' && (s.dir === 'asc' || s.dir === 'desc')) : []
  } catch {
    return []
  }
}
watch(
  () => props.category,
  () => {
    // A shared link (?q=&f=&s=) wins over the remembered sort.
    const q = route.query
    clearTimeout(urlTimer)
    search.value = query.value = typeof q.q === 'string' ? q.q : ''
    onlySaved.value = q.sv === '1'
    rules.value = typeof q.f === 'string' ? decodeRules(q.f) : []
    sorts.value = typeof q.s === 'string' ? decodeSorts(q.s) : loadSort()
    clearSelection()
    cancelMeasure()
  },
  { immediate: true },
)
// Keep the view in the URL so it can be shared (the outfit page manages its own query).
function writeUrl() {
  if (isTool.value || !props.category) return
  const next = { ...route.query, q: search.value || undefined, f: encodeRules(rules.value) || undefined, s: encodeSorts(sorts.value) || undefined, sv: onlySaved.value ? '1' : undefined }
  if (next.q === route.query.q && next.f === route.query.f && next.s === route.query.s && next.sv === route.query.sv) return
  router.replace({ query: next })
}
// Once per pause in typing: every change of address runs the router.
watch([search, rules, sorts, onlySaved], () => {
  clearTimeout(urlTimer)
  urlTimer = setTimeout(writeUrl, URL_DELAY)
})
// Saved only when the viewer changes it here: opening someone's link mustn't replace the remembered sort.
function setSorts(v: SortKey[]) {
  sorts.value = v
  try {
    localStorage.setItem(sortKey(), JSON.stringify(v))
  } catch {}
}

const allItems = computed<CosmeticItem[]>(() => {
  if (!ready.value || !props.category || isTool.value) return []
  if (collection.value) return collection.value.items.map((id) => provider.value.itemById?.(id)).filter((it): it is CosmeticItem => !!it)
  return provider.value.items(props.category)
})
// A collection mixes categories: offer the union of their fields (multi options merged).
const fields = computed<FieldDef[]>(() => {
  if (!ready.value || !props.category || isTool.value) return []
  if (!collection.value) return provider.value.fields(props.category)
  return mergeFields([...new Set(allItems.value.map((it) => it.category))].map((cat) => provider.value.fields(cat)))
})

// ---- collection actions -----------------------------------------------------
const importInput = ref<HTMLInputElement>()
async function newCollection() {
  const name = await askText({ title: 'New collection', icon: 'pi pi-bookmark', placeholder: 'Collection name', confirmLabel: 'Create' })
  if (!name) return
  const c = collections.value.create(name)
  router.push(`/${props.provider}/${COLLECTION_PREFIX}${c.id}`)
}
async function renameCollection() {
  const c = collection.value
  if (!c) return
  const name = await askText({ title: 'Rename collection', icon: 'pi pi-pencil', input: c.name, placeholder: 'Collection name', confirmLabel: 'Rename' })
  if (name) collections.value.rename(c.id, name)
}
async function deleteCollection() {
  const c = collection.value
  if (!c || c.id === FAV) return
  const ok = await askConfirm({
    title: 'Delete collection',
    icon: 'pi pi-trash',
    message: `"${c.name}" (${plural(c.items.length, 'item')}) will be deleted. This can't be undone.`,
    confirmLabel: 'Delete',
    danger: true,
  })
  if (!ok) return
  collections.value.remove(c.id)
  router.push(`/${props.provider}/${COLLECTION_PREFIX}${FAV}`)
}
function exportCollection() {
  const c = collection.value
  if (!c) return
  const json = collections.value.exportJson([c.id], (id) => provider.value.itemById?.(id)?.name)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  a.download = `${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
async function importCollections(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const n = collections.value.importJson(await file.text())
    notify('Import finished', `Imported ${plural(n, 'item')}.`, 'pi pi-check-circle')
  } catch (err) {
    notify('Import failed', String(err), 'pi pi-times-circle')
  } finally {
    ;(e.target as HTMLInputElement).value = ''
  }
}

// Image width/height are read lazily (a few header bytes per file) once a rule or sort needs them.
const needsDims = computed(() => [...rules.value, ...sorts.value].some((x) => x.field === 'width' || x.field === 'height'))
watch([needsDims, allItems], async ([need]) => {
  if (!need || !provider.value.ensureDimensions) return
  cancelMeasure()
  const ctl = (abort = new AbortController())
  let last = 0
  await provider.value.ensureDimensions(
    allItems.value,
    (done, total) => {
      measuring.value = { done, total }
      if (done - last >= 100 || done === total) (last = done, dimVersion.value++)
    },
    ctl.signal,
  )
  if (!ctl.signal.aborted) dimVersion.value++
})

// Search and "Only saved" hide items. Filter and sort never remove anything.
const items = computed(() => {
  void dimVersion.value
  const list = applyView(allItems.value, query.value, [], [], fields.value)
  return onlySaved.value && !collection.value ? list.filter((it) => collections.value.of(it.id).length) : list
})

// ---- selection, filter and sort -------------------------------------------
// One bar. The "scope" is the selection when there is one, otherwise everything shown.
//  - sort orders the scope (the selected cards reorder among their own grid slots; unselected stay put)
//  - filter never hides: scope items that fail are grayed out, scope items that pass move to the top
const selectedSet = computed(() => new Set(selection.value))
const ordered = computed(() => {
  void dimVersion.value
  if (!sorts.value.length) return items.value
  if (!selection.value.length) return applyView(items.value, '', [], sorts.value, fields.value)
  const sorted = applyView(items.value.filter((it) => selectedSet.value.has(it.id)), '', [], sorts.value, fields.value)
  let k = 0
  return items.value.map((it) => (selectedSet.value.has(it.id) ? sorted[k++]! : it))
})
const scope = computed(() => (selection.value.length ? ordered.value.filter((it) => selectedSet.value.has(it.id)) : ordered.value))
// Ids of the scope items that pass the filter (null = no filter).
const passes = computed<Set<string> | null>(() =>
  rules.value.length ? new Set(applyView(scope.value, '', rules.value, [], fields.value).map((it) => it.id)) : null,
)
const displayItems = computed(() => {
  const p = passes.value
  if (!p) return ordered.value
  const top: CosmeticItem[] = []
  const rest: CosmeticItem[] = []
  for (const it of ordered.value) (p.has(it.id) ? top : rest).push(it)
  return top.concat(rest)
})
// What Export and Compare act on: the scope items that pass the filter, in shown order.
const actionItems = computed(() => (passes.value ? scope.value.filter((it) => passes.value!.has(it.id)) : scope.value))
const allSelected = computed(() => items.value.length > 0 && selectedSet.value.size >= items.value.length && items.value.every((it) => selectedSet.value.has(it.id)))
const toggleSelectAll = () => (allSelected.value ? clearSelection() : setSelection(items.value.map((it) => it.id)))
const canCompare = computed(() => selection.value.length > 0 && actionItems.value.length >= 2 && actionItems.value.length <= MAX_COMPARE)
const compareHint = computed(() => {
  if (!selection.value.length) return 'Tick 2 to ' + MAX_COMPARE + ' cards to compare them side by side'
  const n = actionItems.value.length
  if (n < 2) return `Needs at least 2 selected items${passes.value ? ' that pass the filter' : ''} (${n} now). Tick more cards${passes.value ? ' or adjust the filter' : ''}.`
  if (n > MAX_COMPARE) return `At most ${MAX_COMPARE} items can be compared (${n} selected). Untick some cards or narrow the selection with a filter.`
  return 'Compare side by side'
})
const exportHint = computed(() => {
  if (!selection.value.length) return 'Tick cards (or use Select all) to export their source files as a ZIP'
  if (!actionItems.value.length) return 'None of the selected items pass the filter. Adjust or clear the filter, or select more cards.'
  return `Export the source files of ${plural(actionItems.value.length, 'item')} as a ZIP`
})
const compare = () => router.replace({ query: { ...route.query, cmp: actionItems.value.map((it) => it.id).join(',') } })

// Cards per row (zoom): fewer columns means bigger previews.
const COLS_KEY = 'assetviewer.cols'
// To start with, as many as make cards about this wide beside the sidebar and the details panel.
const CARD = 180
// The panel's width is --av-panel in style.css.
const beside = window.innerWidth > 1100 ? 244 + Math.min(498, Math.max(332, window.innerWidth * 0.346)) : window.innerWidth > 768 ? 244 : 0
const cols = ref(Math.min(12, Math.max(2, Math.round((window.innerWidth - beside) / CARD))))
try {
  const saved = Number(localStorage.getItem(COLS_KEY))
  if (saved >= 2 && saved <= 12) cols.value = saved
} catch {}
watch(cols, (c) => {
  try {
    localStorage.setItem(COLS_KEY, String(c))
  } catch {}
})

// On a phone the sidebar folds behind a button (it would fill the screen) and closes once a page is picked.
const menuOpen = ref(false)
watch(() => [props.provider, props.category], () => (menuOpen.value = false))
const pageLabel = computed(() => (isHome.value ? 'Home' : isOutfit.value ? 'Outfit' : collection.value?.name ?? categories.value.find((c) => c.id === props.category)?.label ?? 'Menu'))
// Ids the catalog doesn't know (an item that was removed, a foreign import) are kept but not counted: they never show.
const knownCount = (ids: string[]) => ids.filter((id) => provider.value.itemById?.(id)).length

// Resting the pointer on a category fetches what its first cards show, so a click finds the files there.
const AHEAD = 12
const fetched = new Set<string>()
let hoverTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(hoverTimer))
function pointAt(e: Event) {
  clearTimeout(hoverTimer)
  const id = (e.target as Element).closest<HTMLElement>('[data-cat]')?.dataset.cat
  if (!id || id === props.category || local.value || fetched.has(id) || saveData()) return
  hoverTimer = setTimeout(() => {
    fetched.add(id)
    const p = provider.value
    for (const it of p.items(id).slice(0, AHEAD)) {
      if (it.render === 'image' || it.thumb === 'image') void p.imageUrl(it).catch(() => {})
      else if (it.render === '3d' && !it.thumb) void p.sourceFiles?.(it).catch(() => {})
    }
  }, 100)
}

// ---- the sidebar ----
const listGroups = computed(() => {
  const groups = new Map<string, CategoryDef[]>()
  for (const c of categories.value) {
    // The outfit has a row of its own.
    if (c.group === 'Tools') continue
    const g = c.group ?? ''
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g)!.push(c)
  }
  // "All" and the cosmetics need no heading.
  return [...groups].map(([label, list]) => ({ label: label.startsWith('Cosmetics') ? '' : label.replace(/ \(.*/, ''), folds: label.startsWith('Resources'), list }))
})
// Of all providers together, the ones that are missing.
const failed = computed(() => (ready.value ? (provider.value.sources?.() ?? []).filter((s) => s.state === 'failed') : []))
const hasOutfit = computed(() => ready.value && categories.value.some((c) => c.id === 'outfit'))
// Resources are many and seldom wanted: folded until opened, or when one of them is the page.
const RES_KEY = 'assetviewer.resources'
const resOpen = ref(false)
try {
  resOpen.value = localStorage.getItem(RES_KEY) === '1'
} catch {}
function toggleRes(open: boolean) {
  resOpen.value = open
  try {
    localStorage.setItem(RES_KEY, open ? '1' : '0')
  } catch {}
}
const resShown = (list: CategoryDef[]) => resOpen.value || list.some((c) => c.id === props.category)
const to = (id: string) => `/${props.provider}/${id}`

// Turning models instead of icons, once the page itself is done and where they are on screen.
const sideMenu = ref<HTMLElement>()
const sideLayer = ref<HTMLElement>()
provideMinis(sideMenu, sideLayer)
// A few specks of an effect say nothing at this size.
const NO_PICTURE = new Set(['everything', 'auras'])
const pictures = ref(false)
watch(ready, (r) => {
  pictures.value = false
  if (r && !saveData() && !window.matchMedia?.('(max-width: 768px)').matches) whenIdle(() => (pictures.value = ready.value))
})
const pictureOf = computed(() => {
  const out = new Map<string, CosmeticItem>()
  if (!pictures.value) return out
  for (const g of listGroups.value) {
    if (g.folds) continue
    for (const c of g.list) {
      const it = NO_PICTURE.has(c.id) ? undefined : provider.value.items(c.id).find((x) => x.render === '3d' && !x.thumb)
      if (it) out.set(c.id, it)
    }
  }
  return out
})
const worn = computed(() => (ready.value ? useOutfit(provider.value).worn.value : []))
const wornModel = computed(() => {
  const list = worn.value
  const dress = provider.value.dressPlayer
  if (!pictures.value || !list.length || !dress) return undefined
  return { id: `${provider.value.id}:${skinName.value}:${list.map((it) => it.id).join()}`, load: () => provider.value.dressPlayer!(list) }
})

// ---- header menus ----
const viewPop = ref<InstanceType<typeof Popover>>()
const manage = ref<InstanceType<typeof Menu>>()
const manageItems = computed(() => [
  { label: 'Rename', icon: 'pi pi-pencil', command: () => void renameCollection() },
  { label: 'Export as JSON', icon: 'pi pi-file-export', command: exportCollection },
  { label: 'Import JSON', icon: 'pi pi-file-import', command: () => importInput.value?.click() },
  ...(collection.value && collection.value.id !== FAV ? [{ label: 'Delete', icon: 'pi pi-trash', command: () => void deleteCollection() }] : []),
])
const wearables = computed(() => (collection.value && ready.value ? allItems.value.filter((it) => useOutfit(provider.value).canWear(it)) : []))
/** Puts on the first item for each slot, over what is worn already. */
async function wearAll() {
  const look = useOutfit(provider.value)
  const set: Record<string, string> = {}
  for (const it of wearables.value) set[it.category] ??= it.id
  await look.setAll({ ...look.outfit.value, ...set }, Object.keys(set))
  router.push(to('outfit'))
}
</script>

<template>
  <div class="layout">
    <aside class="side">
      <ProviderSwitch :provider="provider.id" class="side-switch" />
      <button type="button" class="menu-toggle btn" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
        <i class="pi pi-bars" /><span class="menu-label">{{ pageLabel }}</span><i class="pi pi-chevron-down chev" />
      </button>
      <div class="side-body" :class="{ open: menuOpen }">
        <div ref="sideMenu" class="side-menu" @pointerover="pointAt" @pointerleave="pointAt">
          <div class="inner">
            <div ref="sideLayer" class="layer" />
            <nav v-if="ready" aria-label="Pages">
              <RouterLink v-if="hasOutfit && !needsSetup" :to="to('outfit')" class="row look" :class="{ on: isOutfit }">
                <ItemThumb :provider="provider" :model="wornModel" icon="pi-user" first class="pic" />
                <span class="label">Outfit<small>{{ worn.length ? `${worn.length} worn` : 'Nothing worn yet' }}</small></span>
                <i class="pi pi-chevron-right" />
              </RouterLink>
              <RouterLink :to="to('home')" class="row" :class="{ on: isHome }"><span class="pic"><i class="pi pi-home" /></span><span class="label">Home</span></RouterLink>
              <p v-for="s in failed" :key="s.id" class="wait-files">{{ s.name }} couldn't be loaded.</p>
              <p v-if="needsSetup" class="wait-files">Categories and collections show up here once your files are connected.</p>
              <template v-else>
                <template v-for="g in listGroups" :key="g.label + g.list[0]!.id">
                  <button v-if="g.folds" type="button" class="heading" :aria-expanded="resShown(g.list)" @click="toggleRes(!resShown(g.list))">{{ g.label }}<i :class="resShown(g.list) ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" /></button>
                  <h2 v-else-if="g.label" class="heading">{{ g.label }}</h2>
                  <template v-if="!g.folds || resShown(g.list)">
                    <RouterLink v-for="c in g.list" :key="c.id" :to="to(c.id)" class="row" :class="{ on: c.id === category }" :data-cat="c.id">
                      <ItemThumb :provider="provider" :item="pictureOf.get(c.id)" :icon="c.icon" class="pic" />
                      <span class="label">{{ c.label }}</span>
                      <span class="num">{{ c.count.toLocaleString() }}</span>
                    </RouterLink>
                  </template>
                </template>
                <h2 class="heading">Collections</h2>
                <RouterLink v-for="c in collections.all()" :key="c.id" :to="to(COLLECTION_PREFIX + c.id)" class="row" :class="{ on: category === COLLECTION_PREFIX + c.id }">
                  <span class="pic"><i class="pi pi-bookmark" /></span>
                  <span class="label">{{ c.name }}</span>
                  <span class="num">{{ knownCount(c.items).toLocaleString() }}</span>
                </RouterLink>
                <button type="button" class="row new" @click="newCollection"><span class="pic"><i class="pi pi-plus" /></span><span class="label">New collection</span></button>
              </template>
            </nav>
            <div v-else-if="!error" class="menu-wait" aria-hidden="true"><i v-for="i in 14" :key="i" /></div>
          </div>
        </div>
        <SideControls />
        <SiteInfo :provider="provider.id" />
      </div>
    </aside>
    <section class="main" :class="{ items: !isTool && !needsSetup && !error }">
      <Message v-if="error" severity="error" class="m">{{ error }}</Message>
      <div v-else-if="!ready && (local || isOutfit)" class="center"><ProgressSpinner /></div>
      <LocalSetup v-else-if="needsSetup && provider.setup" :key="provider.id" :setup="provider.setup" :name="provider.name" @connected="reloadKey++" />
      <template v-else>
        <HomeView v-if="isHome" :provider="provider" @disconnected="reloadKey++" />
        <OutfitBuilder v-else-if="isOutfit" :provider="provider" />
        <template v-else>
          <header class="toolbar">
            <FilterBar v-model:search="search" v-model:rules="rules" :sorts="sorts" :fields="fields" :matching="passes?.size" :measuring="measuring" @update:sorts="setSorts">
              <template #title>
                <h1 class="title">
                  <span class="text">{{ pageLabel }}</span> <small class="count"><template v-if="ready">{{ plural(items.length, 'item') }}</template></small>
                </h1>
              </template>
              <button v-if="!collection" type="button" class="btn" :class="{ on: onlySaved }" :aria-pressed="onlySaved" title="Show only what is in one of your collections" @click="onlySaved = !onlySaved">Only saved</button>
              <button type="button" class="btn" :disabled="!items.length" @click="toggleSelectAll">{{ allSelected ? 'Deselect all' : 'Select all' }}</button>
              <button type="button" class="btn" aria-haspopup="true" @click="viewPop?.toggle($event)">View<i class="pi pi-chevron-down chev" /></button>
              <template v-if="collection">
                <button type="button" class="btn" aria-haspopup="true" @click="manage?.toggle($event)">Manage<i class="pi pi-chevron-down chev" /></button>
                <ExportButton v-if="!selection.length" :provider="provider" :items="actionItems" :name="collection.name" />
                <button v-if="provider.dressPlayer" type="button" class="btn main" :disabled="!wearables.length" title="Put on the first item for each slot" @click="wearAll">Wear all</button>
              </template>
            </FilterBar>
            <input ref="importInput" type="file" accept="application/json,.json" hidden @change="importCollections" />
          </header>
          <GridPlaceholder v-if="!ready || !Grid" :cols="cols" :view="view" />
          <component
            :is="Grid"
            v-else
            :key="provider.id + category"
            :provider="provider"
            :items="displayItems"
            :cols="cols"
            :view="view"
            :selected="selectedSet"
            :passes="passes"
            @select="toggleSelected"
          />
          <SelectionTray v-if="ready && selection.length" :provider="provider" :items="actionItems" :total="selection.length" @clear="clearSelection">
            <span :title="compareHint"><button type="button" class="btn" :disabled="!canCompare" @click="compare">Compare</button></span>
            <span :title="exportHint"><ExportButton :provider="provider" :items="actionItems" :name="`${collection?.name ?? category ?? 'export'}_selection`" main /></span>
          </SelectionTray>
          <Menu ref="manage" :model="manageItems" popup class="manage" />
          <Popover ref="viewPop">
            <div class="view-options">
              <SelectButton v-model="view" :options="VIEWS" option-value="value" option-label="title" :allow-empty="false" aria-label="View" />
              <label v-if="view === 'grid'" class="zoom"><span>Cards per row <b>{{ cols }}</b></span><Slider v-model="cols" :min="2" :max="12" class="slider" aria-label="Cards per row" /></label>
              <label v-if="view === 'grid'" class="switch-row" title="Everywhere models are shown"><ToggleSwitch v-model="autoRotate" /> Rotate models</label>
            </div>
          </Popover>
        </template>
      </template>
    </section>
  </div>
</template>

<style scoped>
.layout { display: flex; flex: 1; min-height: 0; }
.side { width: 244px; flex: none; display: flex; flex-direction: column; gap: 0.6rem; padding: 0.75rem; border-right: 1px solid var(--av-border); }
/* Only a wrapper for the phone layout; on a desktop its children are the sidebar's own rows. */
.side-body { display: contents; }
.menu-toggle { display: none; }
.side-menu { flex: 1; min-height: 0; overflow-y: auto; }
.inner { position: relative; }
.layer { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
nav { display: flex; flex-direction: column; gap: 1px; }
.row { display: flex; align-items: center; gap: 0.6rem; width: 100%; min-height: 2.2rem; padding: 0 0.7rem 0 0.5rem; border: 0; border-radius: 10px; background: none; color: var(--av-soft); font: inherit; font-size: 0.9rem; text-align: left; text-decoration: none; cursor: pointer; }
.row:hover { background: var(--av-card); }
.row.on { background: var(--av-hover); color: var(--av-text); }
.row:focus-visible, .heading:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -2px; }
.pic { width: 1.9rem; height: 1.9rem; display: grid; place-items: center; flex: none; color: var(--av-mute); }
.label { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.num { font-size: 0.8rem; color: var(--av-mute); font-variant-numeric: tabular-nums; }
.look { min-height: 3.9rem; margin-bottom: 0.3rem; color: var(--av-text); font-weight: 500; }
.look .pic { width: 2.6rem; height: 3.5rem; }
.look small { display: block; font-size: 0.8rem; font-weight: 450; color: var(--av-mute); }
.look > .pi { font-size: 0.75rem; }
.heading { display: flex; align-items: center; gap: 0.5rem; width: 100%; margin: 0.8rem 0 0.2rem; padding: 0.2rem 0.6rem; border: 0; border-radius: 8px; background: none; color: var(--av-mute); font: inherit; font-size: 0.8rem; font-weight: 450; text-align: left; }
button.heading { cursor: pointer; }
.heading .pi { font-size: 0.65rem; }
.new { color: var(--av-mute); }
.wait-files { margin: 0.75rem 0.6rem; font-size: 0.875rem; line-height: 1.45; color: var(--av-mute); }
.menu-wait { display: flex; flex-direction: column; gap: 1.1rem; padding: 0.9rem 0.6rem; }
.menu-wait i { height: 1rem; border-radius: 5px; background: var(--av-card); }
.menu-wait i:nth-child(3n) { width: 70%; }
/* Header, items and selection bar in one column; the details panel beside all three (see CosmeticGrid). */
section.main { position: relative; flex: 1; min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto minmax(0, 1fr) auto; }
/* The panel's place is there before the panel is, or the cards would jump. (As wide as useWide() says.) */
@media (min-width: 1101px) { section.main.items { grid-template-columns: minmax(0, 1fr) var(--av-panel); } }
.center { grid-area: 1 / 1 / -1 / -1; display: grid; place-items: center; }
.m { grid-column: 1 / -1; margin: 1rem; }
.toolbar { grid-column: 1; grid-row: 1; --pad-x: 1rem; --pad-y: 0.7rem; padding: var(--pad-y) var(--pad-x); border-bottom: 1px solid var(--av-border); }
.title { margin: 0 0.5rem 0 0; display: flex; align-items: baseline; gap: 0.5rem; min-width: 0; font-size: 1.5rem; font-weight: 500; }
.title .text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.count { font-size: 0.875rem; font-weight: 450; color: var(--av-mute); white-space: nowrap; }
.view-options { display: flex; flex-direction: column; gap: 0.9rem; width: 15rem; padding: 0.25rem; }
.zoom { display: flex; flex-direction: column; gap: 0.9rem; font-size: 0.9rem; }
.zoom span { display: flex; justify-content: space-between; }
.slider { margin: 0 0.6rem 0.3rem; }
@media (max-width: 768px) {
  .layout { flex-direction: column; }
  .side { width: 100%; flex-direction: row; flex-wrap: wrap; align-items: stretch; gap: 0.5rem; padding: 0.5rem; border-right: 0; border-bottom: 1px solid var(--av-border); }
  .side-switch { flex: 1 1 8rem; min-width: 0; }
  .menu-toggle { flex: 1 1 8rem; min-width: 0; display: flex; height: 3rem; }
  .menu-label { flex: 1; min-width: 0; text-align: left; overflow: hidden; text-overflow: ellipsis; }
  .side-body { display: none; flex-basis: 100%; }
  .side-body.open { display: flex; flex-direction: column; gap: 0.75rem; max-height: 70vh; overflow-y: auto; }
  .side-menu { flex: none; overflow: visible; }
  .toolbar { --pad-x: 0.5rem; --pad-y: 0.5rem; }
  .title { flex-basis: 100%; }
}
</style>
