<script setup lang="ts">
import { askText } from '../dialogs'
import Checkbox from 'primevue/checkbox'
import Popover from 'primevue/popover'
import { computed, ref } from 'vue'
import { useCollections } from '../collections'

// The popover listing the collections: searchable, with the item's saved ones first (checked). One serves many buttons.
const props = defineProps<{ provider: string }>()
const emit = defineEmits<{ open: [id: string | null] }>()

const collections = useCollections(props.provider)
const itemId = ref('')
const selected = computed(() => collections.of(itemId.value))
const pop = ref<InstanceType<typeof Popover>>()
const query = ref('')

// The order is decided before the panel opens and stays fixed while it is open, so rows never jump.
const order = ref<string[]>([])
const rows = computed(() => {
  const q = query.value.trim().toLowerCase()
  const rank = (id: string) => (order.value.includes(id) ? 0 : 1)
  return collections
    .all()
    .filter((c) => c.name.toLowerCase().includes(q))
    .map((c) => ({ id: c.id, name: c.name }))
    .sort((a, b) => rank(a.id) - rank(b.id))
})

let shown = false
function toggle(e: Event, id: string) {
  if (!pop.value) return
  const target = e.currentTarget as HTMLElement
  const other = shown && id !== itemId.value
  // Compute the order first; the popover renders its content only once shown.
  order.value = [...collections.of(id)]
  query.value = ''
  if (other) {
    // Open for another card: move there instead of closing.
    pop.value.hide()
    setTimeout(() => ((itemId.value = id), pop.value?.show(e, target)), 0)
    return
  }
  itemId.value = id
  pop.value.toggle(e, target)
}
defineExpose({ toggle })

function onShow() {
  shown = true
  emit('open', itemId.value)
}
function onHide() {
  shown = false
  emit('open', null)
}
const set = (id: string, on: boolean) => collections.set(id, itemId.value, on)
async function create() {
  const item = itemId.value
  pop.value?.hide()
  const name = await askText({ title: 'New collection', icon: 'pi pi-bookmark', placeholder: 'Collection name', confirmLabel: 'Create' })
  if (name) {
    const c = collections.create(name)
    order.value = [...order.value, c.id]
    collections.set(c.id, item, true)
  }
}
</script>

<template>
  <Popover ref="pop" @show="onShow" @hide="onHide">
    <div class="panel">
      <label class="entry"><i class="pi pi-search" /><input v-model="query" type="search" placeholder="Search collections" aria-label="Search collections" autofocus /></label>
      <div class="list">
        <label v-for="r in rows" :key="r.id" class="row">
          <Checkbox :model-value="selected.includes(r.id)" binary @update:model-value="(v: boolean) => set(r.id, v)" />
          <span>{{ r.name }}</span>
        </label>
        <p v-if="!rows.length" class="none">No collections match.</p>
      </div>
      <button type="button" class="btn lift" @click="create"><i class="pi pi-plus" />New collection…</button>
    </div>
  </Popover>
</template>

<style scoped>
.panel { display: flex; flex-direction: column; gap: 0.5rem; width: 16rem; }
.entry { background: var(--av-well); }
.list { display: flex; flex-direction: column; max-height: 14rem; overflow-y: auto; }
.row { display: flex; align-items: center; gap: 0.6rem; flex: none; min-height: var(--h-sm); padding: 0 0.8rem; cursor: pointer; border-radius: var(--r-sm); font-size: var(--t-md); }
.row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row:hover { background: var(--av-hover); }
.none { margin: 0.5rem 0.8rem; font-size: var(--t-md); color: var(--av-mute); }
</style>
