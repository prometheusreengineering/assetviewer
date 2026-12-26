<script setup lang="ts">
import Menu from 'primevue/menu'
import Popover from 'primevue/popover'
import Message from 'primevue/message'
import ProgressSpinner from 'primevue/progressspinner'
import Slider from 'primevue/slider'
import { computed, defineAsyncComponent, onBeforeUnmount, ref, shallowRef, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Grid, loadGrid } from '../components/grid'
import GridPlaceholder from '../components/GridPlaceholder.vue'
import FilterBar from '../components/FilterBar.vue'
import ToggleSwitch from 'primevue/toggleswitch'
import { autoRotate } from '../viewPrefs'
import ProviderSwitch from '../components/ProviderSwitch.vue'
import SideControls from '../components/SideControls.vue'
import ExportButton from '../components/ExportButton.vue'
import ItemThumb from '../components/ItemThumb.vue'
import SelectionTray from '../components/SelectionTray.vue'
import { provideMinis } from '../minis'
import { useOutfit } from '../outfit'
import { skinName } from '../skin'
import { detailFields, readDetails, sampleOf, stageOf, type Stage } from '../detailFields'
import { applyView, decodeRules, decodeSorts, encodeRules, encodeSorts, mergeFields, type Rule, type SortKey } from '../filtering'
import { lazy, saveData, whenIdle } from '../lazy'
import { describePage } from '../pageMeta'
import { needProvider, providers } from '../providers'
import { ALL, PROVIDERS } from '../providers/meta'
import { COLLECTION_PREFIX, FAV, mixesCategories, useCollections } from '../collections'
import { askConfirm, askText, notify } from '../dialogs'
import { categoryText, clientText, flatText, itemText, localText, outfitText } from '../pageText'
import { sectionsOf, type Section } from '../sections'
import { canonicalPath } from '../share'
import { itemSlugs } from '../slugs'
import { clearSelection, MAX_COMPARE, selection, setSelection, toggleSelected } from '../selection'
import type { CosmeticItem, FieldDef } from '../providers/types'

const LocalSetup = defineAsyncComponent(lazy(() => import('../components/LocalSetup.vue')))
const OutfitBuilder = defineAsyncComponent(lazy(() => import('../components/OutfitBuilder.vue')))

const props = defineProps<{ provider: string; page?: string; item?: string }>()
const router = useRouter()
const route = useRoute()
const provider = computed(() => providers[props.provider]!)
// Only a provider that reads the viewer's own files can turn out to need a setup page first.
const local = computed(() => !!PROVIDERS[props.provider]?.local)

const ready = ref(false)
const error = ref('')
const sections = shallowRef<Section[]>([])
const hasOutfitPage = ref(false)
// Bumped when a provider's data source changes (Essential: the viewer connected their folder).
const reloadKey = ref(0)
/** The page's id: its address says it in words (`/lunar/wings` is `dragon_wings`); the id itself works too. */
const category = computed(() => sections.value.flatMap((s) => s.list).find((c) => c.slug === props.page)?.id ?? props.page)
const needsSetup = ref(false)

async function load(stale: () => boolean) {
  ready.value = false
  error.value = ''
  sections.value = []
  if (!provider.value.available) return
  if (!props.page || props.page === 'all-files') router.replace({ path: `/${props.provider}/everything`, query: route.query })
  try {
    const p = await needProvider(props.provider)
    await p.load()
    if (stale()) return
    needsSetup.value = !!provider.value.setup?.needed()
    sections.value = sectionsOf(provider.value)
    hasOutfitPage.value = provider.value.categories().some((c) => c.id === 'outfit')
    // The files behind it may be other ones now.
    useOutfit(provider.value).reload()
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
const isOutfit = computed(() => category.value === 'outfit')
// An item page needs the grid's code: asked for along with the data, not after it.
watch(isOutfit, (tool) => void (tool || loadGrid().catch(() => {})), { immediate: true })
watch(
  ready,
  (r) =>
    r &&
    whenIdle(() => {
      void loadGrid().catch(() => {})
      void import('../components/OutfitBuilder.vue').catch(() => {})
    }),
)
const entryOf = (id?: string) => sections.value.flatMap((s) => s.list).find((c) => c.id === id)
/** The items of a page; an address that isn't in the sidebar can still be a category of the provider's. */
function itemsOn(id: string) {
  const e = entryOf(id)
  return e ? provider.value.items(e.category).filter((it) => it.render === e.render) : provider.value.items(id)
}
const collections = computed(() => useCollections(props.provider))
const collection = computed(() => (category.value?.startsWith(COLLECTION_PREFIX) ? collections.value.get(category.value.slice(COLLECTION_PREFIX.length)) : undefined))
// ---- the open item ----------------------------------------------------------
// It is in the address, so a link opens it: as /lunar/wings/air-wings on its own page, else (All, a collection, a file)
// as ?item=<id>. The build writes a page for search engines under the first kind (scripts/seo).
const slugs = computed(() => {
  const e = entryOf(category.value)
  return !e || local.value || props.provider === ALL || e.render !== '3d' || e.category === 'everything' ? undefined : itemSlugs(itemsOn(e.id))
})
const linked = computed<CosmeticItem | null>(() => {
  if (!ready.value) return null
  if (props.item) {
    for (const [id, slug] of slugs.value ?? []) if (slug === props.item) return provider.value.itemById?.(id) ?? null
    return null
  }
  const id = route.query.item
  return typeof id === 'string' ? (provider.value.itemById?.(id) ?? allItems.value.find((it) => it.id === id) ?? null) : null
})
function openItem(it?: CosmeticItem) {
  const { item: _, ...query } = route.query
  const slug = it && slugs.value?.get(it.id)
  return router.replace({ name: 'page', params: { provider: props.provider, page: entryOf(category.value)?.slug ?? props.page, item: slug ?? '' }, query: it && !slug ? { ...query, item: it.id } : query })
}
// Older links name a page by its id and an item in the query.
watch([ready, () => props.page, () => route.query.item], () => {
  const slug = ready.value && entryOf(category.value)?.slug
  if (slug && (slug !== props.page || (!props.item && linked.value && slugs.value?.has(linked.value.id)))) void openItem(linked.value ?? undefined)
})
// Tab title: the page you're on, then the app.
watchEffect(() => {
  const e = entryOf(category.value)
  const client = props.provider === ALL ? undefined : provider.value.name
  const all = local.value ? localText(provider.value.name) : clientText(client, entryOf('everything')?.count ?? 0)
  const own = linked.value && canonicalPath(provider.value, linked.value)
  if (own) {
    const from = provider.value.origin?.(linked.value!).provider.name ?? provider.value.name
    return describePage(own, itemText(from, String(linked.value!.fields.category), linked.value!.name))
  }
  const text = isOutfit.value
    ? outfitText(client, [])
    : collection.value
      ? { ...all, title: `${collection.value.name} · ${provider.value.name}` }
      : e && e.render !== '3d'
        ? flatText(client, e.title, e.count, e.render)
        : e && e.category !== 'everything'
          ? categoryText(client, e.title, e.count)
          : all
  describePage(`/${props.provider}/${e?.slug ?? props.page ?? 'everything'}`, text)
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
  { value: 'grid', title: 'Grid view' },
  { value: 'list', title: 'List view' },
] as const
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
const measuring = ref<{ done: number; total: number; what: string }>()
let abort: AbortController | undefined
function cancelMeasure() {
  abort?.abort()
  abort = undefined
  measuring.value = undefined
}
onBeforeUnmount(cancelMeasure)
// The last sort is remembered per category.
const sortKey = () => `assetviewer.sort.${props.provider}.${category.value}`
function loadSort(): SortKey[] {
  try {
    const v = JSON.parse(localStorage.getItem(sortKey()) ?? '[]')
    return Array.isArray(v) ? v.filter((s) => typeof s?.field === 'string' && (s.dir === 'asc' || s.dir === 'desc')) : []
  } catch {
    return []
  }
}
watch(
  () => props.page,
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
// Which category it is may only be known once the catalog is there.
watch(category, () => {
  if (!sorts.value.length) sorts.value = loadSort()
})
// Keep the view in the URL so it can be shared (the outfit page manages its own query).
function writeUrl() {
  if (isOutfit.value || !category.value) return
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
  if (!ready.value || !category.value || isOutfit.value) return []
  if (collection.value) return collection.value.items.map((id) => provider.value.itemById?.(id)).filter((it): it is CosmeticItem => !!it)
  return itemsOn(category.value)
})
/** The provider's own fields, then every other detail read so far. */
const fields = computed<FieldDef[]>(() => {
  void detailVersion.value
  return [...ownFields.value, ...(ownFields.value.length ? detailFields(allItems.value, ownFields.value) : [])]
})
// A collection mixes categories: offer the union of their fields (multi options merged).
const ownFields = computed<FieldDef[]>(() => {
  if (!ready.value || !category.value || isOutfit.value) return []
  if (!collection.value) return provider.value.fields(entryOf(category.value)?.category ?? category.value)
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

// What the filter needs but the catalog doesn't have is read once a rule, a sort or the open panel asks for it.
type Reading = 'sizes' | Stage
const WORDS: Record<Reading, string> = { sizes: 'measuring images', lists: 'reading details', files: 'reading files', models: 'loading models' }
/** The field looked at in the filter panel; undefined while that is closed. */
const looked = ref<string>()
const readingFor = (key: string): Reading | undefined => (key === 'width' || key === 'height' ? 'sizes' : stageOf(key))
const needs = computed(() => {
  const want = new Set([...rules.value, ...sorts.value].map((x) => readingFor(x.field)))
  if (looked.value) {
    want.add('lists')
    if (stageOf(looked.value) === 'files') want.add('files')
  }
  return (Object.keys(WORDS) as Reading[]).filter((r) => want.has(r)).join()
})
const detailVersion = ref(0)
watch([needs, allItems, () => !!looked.value], async ([need, list, panel]) => {
  cancelMeasure()
  if (!need || !list.length) return
  const p = provider.value
  const ctl = (abort = new AbortController())
  let last = performance.now()
  const progress = (what: string) => (done: number, total: number) => {
    if (ctl.signal.aborted) return
    const now = performance.now()
    if (now - last < 300 && done < total) return
    last = now
    measuring.value = { done, total, what }
    dimVersion.value++
  }
  const read = async (stage: Stage, from: CosmeticItem[]) => {
    await readDetails(p, from, stage, progress(WORDS[stage]), ctl.signal)
    if (!ctl.signal.aborted) detailVersion.value++
  }
  for (const r of need.split(',') as Reading[]) {
    if (r === 'sizes') await p.ensureDimensions?.(list, progress(WORDS.sizes), ctl.signal)
    else await read(r, list)
    // A few items' files show which fields there are to pick from.
    if (r === 'lists' && panel && !need.includes('files')) await read('files', sampleOf(list))
    if (ctl.signal.aborted) return
  }
  measuring.value = undefined
  dimVersion.value++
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
const beside = window.innerWidth > 1100 ? 244 + Math.min(374, Math.max(300, window.innerWidth * 0.26)) : window.innerWidth > 768 ? 244 : 0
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
watch(() => [props.provider, category.value], () => (menuOpen.value = false))
const pageLabel = computed(() => (isOutfit.value ? 'Outfit' : collection.value?.name ?? entryOf(category.value)?.title ?? 'Menu'))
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
  if (!id || id === category.value || local.value || fetched.has(id) || saveData()) return
  hoverTimer = setTimeout(() => {
    fetched.add(id)
    const p = provider.value
    for (const it of itemsOn(id).slice(0, AHEAD)) {
      if (it.render === 'image' || it.thumb === 'image') void p.imageUrl(it).catch(() => {})
      else if (it.render === '3d' && !it.thumb) void p.sourceFiles?.(it).catch(() => {})
    }
  }, 100)
}

// ---- the sidebar ----
/** Files of the viewer's own can be let go of again. */
async function disconnect() {
  await provider.value.setup?.disconnect?.()
  reloadKey.value++
}
// Of all providers together, the ones that are missing.
const failed = computed(() => (ready.value ? (provider.value.sources?.() ?? []).filter((s) => s.state === 'failed') : []))
const hasOutfit = computed(() => ready.value && hasOutfitPage.value)
// Every section folds. Pictures and files are seldom wanted, so theirs start folded.
const FOLD_KEY = 'assetviewer.sidebar'
const COLLECTIONS = 'collections'
const unfolded = ref<Record<string, boolean>>({ [COLLECTIONS]: true, '3d': true })
try {
  const v = JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}')
  for (const id of [COLLECTIONS, '3d', '2d', 'files']) if (typeof v?.[id] === 'boolean') unfolded.value[id] = v[id]
} catch {}
// Coming to a page unfolds the section it is in; folding it again then is up to the viewer.
const arrived = ref<string>()
watch(
  [ready, () => category.value],
  () => (arrived.value = collection.value ? COLLECTIONS : sections.value.find((s) => s.list.some((c) => c.id === category.value))?.id),
  { immediate: true },
)
const isOpen = (id: string) => arrived.value === id || !!unfolded.value[id]
function toggleSection(id: string) {
  unfolded.value = { ...unfolded.value, [id]: !isOpen(id) }
  if (arrived.value === id) arrived.value = undefined
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(unfolded.value))
  } catch {}
}
const to = (id: string) => `/${props.provider}/${id}`

// The dressed player, once the page itself is done and where it is on screen.
const lookRow = ref<HTMLElement>()
const lookLayer = ref<HTMLElement>()
provideMinis(lookRow, lookLayer)
const pictures = ref(false)
watch(ready, (r) => {
  pictures.value = false
  if (r && !saveData() && !window.matchMedia?.('(max-width: 768px)').matches) whenIdle(() => (pictures.value = ready.value))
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
      <div class="side-top">
        <RouterLink to="/" class="btn square home-link" title="Home" aria-label="Home"><i class="pi pi-home" /></RouterLink>
        <ProviderSwitch :provider="provider.id" class="side-switch" />
      </div>
      <button type="button" class="menu-toggle btn" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
        <i class="pi pi-bars" /><span class="menu-label">{{ pageLabel }}</span><i class="pi pi-chevron-down chev" />
      </button>
      <div class="side-body" :class="{ open: menuOpen }">
        <!-- Above the list rather than in it: what is worn stays in view while that scrolls. -->
        <nav v-if="ready && hasOutfit && !needsSetup" ref="lookRow" class="pinned" aria-label="Outfit">
          <div ref="lookLayer" class="layer" />
          <RouterLink :to="to('outfit')" class="row look" :class="{ on: isOutfit }">
            <ItemThumb v-if="wornModel" :provider="provider" :model="wornModel" icon="" class="pic" />
            <span class="label">Outfit<small>{{ worn.length ? `${worn.length} worn` : 'Nothing worn yet' }}</small></span>
          </RouterLink>
        </nav>
        <div class="side-menu" @pointerover="pointAt" @pointerleave="pointAt">
          <div class="inner">
            <nav v-if="ready" aria-label="Pages">
              <p v-for="s in failed" :key="s.id" class="wait-files">{{ s.name }} couldn't be loaded.</p>
              <p v-if="needsSetup" class="wait-files">Categories and collections show up here once your files are connected.</p>
              <template v-else>
                <button type="button" class="heading" :aria-expanded="isOpen(COLLECTIONS)" @click="toggleSection(COLLECTIONS)">Collections<i :class="isOpen(COLLECTIONS) ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" /></button>
                <template v-if="isOpen(COLLECTIONS)">
                  <RouterLink v-for="c in collections.all()" :key="c.id" :to="to(COLLECTION_PREFIX + c.id)" class="row" :class="{ on: category === COLLECTION_PREFIX + c.id }">
                    <span class="label">{{ c.name }}</span>
                    <span class="num">{{ knownCount(c.items).toLocaleString() }}</span>
                  </RouterLink>
                  <button type="button" class="row new" @click="newCollection"><span class="label">New collection</span></button>
                </template>
                <template v-for="s in sections" :key="s.id">
                  <button type="button" class="heading" :aria-expanded="isOpen(s.id)" @click="toggleSection(s.id)">{{ s.label }}<i :class="isOpen(s.id) ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" /></button>
                  <template v-if="isOpen(s.id)">
                    <RouterLink v-for="c in s.list" :key="c.id" :to="to(c.slug)" class="row" :class="{ on: c.id === category }" :data-cat="c.id">
                      <span class="label">{{ c.label }}</span>
                      <span class="num">{{ c.count.toLocaleString() }}</span>
                    </RouterLink>
                  </template>
                </template>
                <button v-if="provider.setup?.disconnect" type="button" class="row new" title="Forget your files (and any copy kept in this browser)" @click="disconnect"><span class="label">Disconnect files</span></button>
              </template>
            </nav>
            <div v-else-if="!error" class="menu-wait" aria-hidden="true"><i v-for="i in 14" :key="i" /></div>
          </div>
        </div>
        <SideControls />
      </div>
    </aside>
    <section class="main" :class="{ items: !isOutfit && !needsSetup && !error }">
      <Message v-if="error" severity="error" class="m">{{ error }}</Message>
      <div v-else-if="!ready && (local || isOutfit)" class="center"><ProgressSpinner /></div>
      <LocalSetup v-else-if="needsSetup && provider.setup" :key="provider.id" :setup="provider.setup" :name="provider.name" @connected="reloadKey++" />
      <template v-else>
        <OutfitBuilder v-if="isOutfit" :provider="provider" />
        <template v-else>
          <header class="toolbar">
            <FilterBar v-model:search="search" v-model:rules="rules" :sorts="sorts" :fields="fields" :matching="passes?.size" :measuring="measuring" @update:sorts="setSorts" @look="(f?: string) => (looked = f)">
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
          <GridPlaceholder v-if="!ready || !Grid" :cols="cols" :view="view" :brief="provider.id !== ALL && !mixesCategories(category)" />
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
            :category="category ?? ''"
            :linked="linked"
            @open="openItem"
            @close="openItem()"
            @select="toggleSelected"
          />
          <SelectionTray v-if="ready && selection.length" :provider="provider" :items="actionItems" :total="selection.length" @clear="clearSelection">
            <span :title="compareHint"><button type="button" class="btn" :disabled="!canCompare" @click="compare">Compare</button></span>
            <span :title="exportHint"><ExportButton :provider="provider" :items="actionItems" :name="`${collection?.name ?? category ?? 'export'}_selection`" main /></span>
          </SelectionTray>
          <Menu ref="manage" :model="manageItems" popup class="manage" />
          <Popover ref="viewPop">
            <div class="view-options">
              <div class="seg" role="group" aria-label="View">
                <button v-for="o in VIEWS" :key="o.value" type="button" :aria-pressed="view === o.value" @click="view = o.value">{{ o.title }}</button>
              </div>
              <label v-if="view === 'grid'" class="zoom"><span>Cards per row <b>{{ cols }}</b></span><Slider v-model="cols" :min="2" :max="12" class="slider" aria-label="Cards per row" /></label>
              <label v-if="view === 'grid'" class="switch-row" title="Everywhere models are shown">Rotate models<ToggleSwitch v-model="autoRotate" /></label>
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
.side-top { display: flex; gap: 0.4rem; }
.side-switch { flex: 1; min-width: 0; }
.btn.home-link { width: 3rem; height: 3rem; }
/* Only a wrapper for the phone layout; on a desktop its children are the sidebar's own rows. */
.side-body { display: contents; }
.menu-toggle { display: none; }
/* Reaches over the sidebar's padding, so its scrollbar (10px, room always kept) is at the edge and the rows stay in line. */
.side-menu { flex: 1; min-height: 0; margin-right: -0.75rem; padding-right: calc(0.75rem - 10px); overflow-y: auto; scrollbar-gutter: stable; }
.pinned { position: relative; flex: none; }
.layer { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
nav { display: flex; flex-direction: column; gap: 1px; }
.row { display: flex; align-items: center; gap: 0.6rem; width: 100%; min-height: var(--h-sm); padding: 0 0.7rem; border: 0; border-radius: var(--r-sm); background: none; color: var(--av-soft); font: inherit; font-size: var(--t-md); text-align: left; text-decoration: none; cursor: pointer; }
.row:hover { background: var(--av-card); }
.row.on { background: var(--av-hover); color: var(--av-text); }
.row:focus-visible, .heading:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -2px; }
.label { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.num { font-size: var(--t-sm); color: var(--av-mute); font-variant-numeric: tabular-nums; }
.look { min-height: 3.9rem; border-radius: var(--r); background: var(--av-card); color: var(--av-text); font-weight: 500; }
.look:hover { background: var(--av-hover); }
.look .pic { width: 2.6rem; height: 3.5rem; }
.look small { display: block; font-size: var(--t-sm); font-weight: 450; color: var(--av-mute); }
.heading { display: flex; align-items: center; gap: 0.5rem; width: 100%; margin: 0.8rem 0 0.2rem; padding: 0.2rem 0.7rem; border: 0; border-radius: var(--r-sm); background: none; color: var(--av-mute); font: inherit; font-size: var(--t-sm); font-weight: 450; text-align: left; }
button.heading { cursor: pointer; }
.heading .pi { font-size: 0.7rem; }
.new { color: var(--av-mute); }
.wait-files { margin: 0.75rem 0.7rem; font-size: var(--t-md); line-height: 1.45; color: var(--av-mute); }
.menu-wait { display: flex; flex-direction: column; gap: 1.1rem; padding: 0.9rem 0.7rem; }
.menu-wait i { height: 1rem; border-radius: 5px; background: var(--av-card); }
.menu-wait i:nth-child(3n) { width: 70%; }
/* Header, items and selection bar in one column; the details panel beside all three (see CosmeticGrid). */
section.main { position: relative; flex: 1; min-width: 0; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto minmax(0, 1fr) auto; }
/* The panel's place is there before the panel is, or the cards would jump. (As wide as useWide() says.) */
@media (min-width: 1101px) { section.main.items { grid-template-columns: minmax(0, 1fr) var(--av-panel); } }
.center { grid-area: 1 / 1 / -1 / -1; display: grid; place-items: center; }
.m { grid-column: 1 / -1; margin: 1rem; }
.toolbar { grid-column: 1; grid-row: 1; --pad-x: 1rem; --pad-y: 0.75rem; padding: var(--pad-y) var(--pad-x); border-bottom: 1px solid var(--av-border); }
.title { margin: 0 0.5rem 0 0; display: flex; align-items: baseline; gap: 0.5rem; min-width: 0; font-size: var(--t-xl); font-weight: 500; }
.title .text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.count { font-size: var(--t-md); font-weight: 450; color: var(--av-mute); white-space: nowrap; }
.view-options { display: flex; flex-direction: column; gap: 0.9rem; width: 16rem; }
.zoom { display: flex; flex-direction: column; gap: 0.45rem; font-size: var(--t-md); }
.zoom span { display: flex; justify-content: space-between; }
/* The handle is centred on the ends of its track, so the track is shorter and its ends drawn on: all edges line up. */
.slider.p-slider { width: auto; margin: 0 10px; }
.slider :deep(.p-slider-track)::before, .slider :deep(.p-slider-track)::after { content: ''; position: absolute; top: 0; bottom: 0; width: 12px; background: inherit; }
.slider :deep(.p-slider-track)::before { left: -10px; border-radius: 3px 0 0 3px; background: var(--p-primary-color); }
.slider :deep(.p-slider-track)::after { right: -10px; border-radius: 0 3px 3px 0; }
.slider :deep(.p-slider-handle) { z-index: 1; }
.slider :deep(.p-slider-range) { z-index: 1; }
.view-options .switch-row { justify-content: space-between; }
.view-options .seg { align-self: stretch; background: var(--av-well); }
.view-options .seg button { flex: 1; }
@media (max-width: 768px) {
  .layout { flex-direction: column; }
  .side { width: 100%; flex-direction: row; flex-wrap: wrap; align-items: stretch; gap: 0.5rem; padding: 0.5rem; border-right: 0; border-bottom: 1px solid var(--av-border); }
  .side-top { flex: 1 1 11rem; min-width: 0; }
  .menu-toggle { flex: 1 1 8rem; min-width: 0; display: flex; height: 3rem; }
  .menu-label { flex: 1; min-width: 0; text-align: left; overflow: hidden; text-overflow: ellipsis; }
  .side-body { display: none; flex-basis: 100%; }
  .side-body.open { display: flex; flex-direction: column; gap: 0.75rem; max-height: 70vh; overflow-y: auto; }
  /* Here the whole menu scrolls. */
  .pinned { position: sticky; top: 0; z-index: 3; background: var(--av-bg); }
  .side-menu { flex: none; margin-right: 0; padding-right: 0; overflow: visible; scrollbar-gutter: auto; }
  .toolbar { --pad-x: 0.5rem; --pad-y: 0.5rem; }
  .title { flex-basis: 100%; }
}
</style>
