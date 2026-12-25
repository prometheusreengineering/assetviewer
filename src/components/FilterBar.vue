<script setup lang="ts">
import Button from 'primevue/button'
import Chip from 'primevue/chip'
import InputText from 'primevue/inputtext'
import Popover from 'primevue/popover'
import ToggleSwitch from 'primevue/toggleswitch'
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import { OPS, toArray, type Rule, type SortKey } from '../filtering'
import { lazy, whenIdle } from '../lazy'
import type { FieldDef } from '../providers/types'

// The editors in the popovers are most of PrimeVue's weight and rarely the first thing used.
const editors = {
  datePicker: () => import('primevue/datepicker'),
  inputNumber: () => import('primevue/inputnumber'),
  multiSelect: () => import('primevue/multiselect'),
  select: () => import('primevue/select'),
}
const DatePicker = defineAsyncComponent(lazy(editors.datePicker))
const InputNumber = defineAsyncComponent(lazy(editors.inputNumber))
const MultiSelect = defineAsyncComponent(lazy(editors.multiSelect))
const Select = defineAsyncComponent(lazy(editors.select))
whenIdle(() => Object.values(editors).forEach((load) => void load().catch(() => {})))

const props = defineProps<{ fields: FieldDef[]; measuring?: { done: number; total: number } }>()
const search = defineModel<string>('search', { required: true })
const rules = defineModel<Rule[]>('rules', { required: true })
const sorts = defineModel<SortKey[]>('sorts', { required: true })

const byKey = computed(() => new Map(props.fields.map((f) => [f.key, f])))
const fieldOptions = computed(() => props.fields.map((f) => ({ label: f.label, value: f.key })))

// ---- filter editor -------------------------------------------------------
const filterPop = ref<InstanceType<typeof Popover>>()
const draft = ref<Rule>({ id: 0, field: '', op: 'contains', value: '' })
const editing = ref(false)
// Rules can also come from a link, so new ids continue after the existing ones.
const nextId = () => Math.max(0, ...rules.value.map((r) => r.id)) + 1

const draftDef = computed(() => byKey.value.get(draft.value.field))
const draftOps = computed(() => (draftDef.value ? OPS[draftDef.value.type] : []))
const asDate = (ms: unknown) => (typeof ms === 'number' ? new Date(ms) : null)
const dayStart = (d: Date | null) => (d ? new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() : null)

function blank(field: string): Rule {
  const def = byKey.value.get(field)!
  const value = def.type === 'multi' ? [] : def.type === 'bool' ? true : def.type === 'text' ? '' : null
  return { id: nextId(), field, op: OPS[def.type][0]!.op, value }
}
function openFilter(e: Event, rule?: Rule) {
  editing.value = !!rule
  // A linked rule's value may not suit its field (a text op on a list field): the list editor needs a list.
  const list = rule && (Array.isArray(rule.value) || byKey.value.get(rule.field)?.type === 'multi')
  draft.value = rule ? { ...rule, value: list ? [...toArray(rule.value)] : rule.value } : blank(props.fields[0]!.key)
  const target = e.currentTarget as HTMLElement
  filterPop.value!.hide()
  setTimeout(() => filterPop.value!.show(e, target), 0)
}
function pickField(field: string) {
  draft.value = { ...blank(field), id: draft.value.id }
}
function saveFilter() {
  const r = { ...draft.value }
  const i = rules.value.findIndex((x) => x.id === r.id)
  rules.value = i >= 0 ? rules.value.map((x) => (x.id === r.id ? r : x)) : [...rules.value, r]
  filterPop.value!.hide()
}
function removeRule(id: number) {
  // Its editor may be open; the rule is going away.
  if (editing.value && draft.value.id === id) filterPop.value?.hide()
  rules.value = rules.value.filter((r) => r.id !== id)
}
// A click on a chip's remove (x) icon bubbles to the chip itself; it must not open the editor.
const onChip = (e: Event, r: Rule) => !(e.target as HTMLElement).closest('.p-chip-remove-icon') && openFilter(e, r)
const onSortChip = (e: Event) => !(e.target as HTMLElement).closest('.p-chip-remove-icon') && sortPop.value!.toggle(e)

function fmt(v: unknown, def: FieldDef): string {
  if (def.type === 'date') return typeof v === 'number' ? new Date(v).toISOString().slice(0, 10) : '…'
  if (def.type === 'number') return v === null || v === undefined ? '…' : Number(v).toLocaleString()
  if (def.type === 'multi') return toArray(v).join(', ') || '…'
  return String(v ?? '')
}
function describe(r: Rule): string {
  const def = byKey.value.get(r.field)
  if (!def) return r.field
  if (def.type === 'bool') return `${def.label}: ${r.value ? 'yes' : 'no'}`
  const op = OPS[def.type].find((o) => o.op === r.op)?.label ?? r.op
  const v = r.op === 'between' ? `${fmt(r.value, def)} – ${fmt(r.value2, def)}` : fmt(r.value, def)
  return `${def.label} ${op} ${v}`
}

// ---- sort editor ---------------------------------------------------------
const sortPop = ref<InstanceType<typeof Popover>>()
const sortLabel = (s: SortKey) => `${byKey.value.get(s.field)?.label ?? s.field} ${s.dir === 'asc' ? '↑' : '↓'}`
function addSort() {
  const used = new Set(sorts.value.map((s) => s.field))
  const f = props.fields.find((x) => !used.has(x.key)) ?? props.fields[0]!
  sorts.value = [...sorts.value, { field: f.key, dir: f.type === 'date' || f.type === 'number' ? 'desc' : 'asc' }]
}
const setSort = (i: number, patch: Partial<SortKey>) => (sorts.value = sorts.value.map((s, j) => (j === i ? { ...s, ...patch } : s)))
function moveSort(i: number, d: number) {
  const a = [...sorts.value]
  const j = i + d
  if (j < 0 || j >= a.length) return
  ;[a[i], a[j]] = [a[j]!, a[i]!]
  sorts.value = a
}
function openSort(e: Event) {
  if (!sorts.value.length) addSort()
  sortPop.value!.toggle(e)
}
// Popovers are anchored to chips/buttons: close them when the sort list empties or this bar goes away,
// otherwise they float in the corner with nothing to point at.
watch(() => sorts.value.length, (n) => !n && sortPop.value?.hide())
onBeforeUnmount(() => {
  filterPop.value?.hide()
  sortPop.value?.hide()
})
const clearAll = () => ((rules.value = []), (sorts.value = []), (search.value = ''))
</script>

<template>
  <div class="bar">
    <InputText v-model="search" placeholder="Search names…" class="search" />
    <Button size="small" severity="secondary" aria-haspopup="true" @click="openFilter($event)"><i class="pi pi-filter" /><span>Filter</span><i class="pi pi-chevron-down chev" /></Button>
    <Button size="small" severity="secondary" aria-haspopup="true" @click="openSort($event)"><i class="pi pi-sort-amount-down" /><span>Sort</span><i class="pi pi-chevron-down chev" /></Button>
    <slot />
  </div>
  <div v-if="rules.length || sorts.length" class="chips">
    <Chip v-for="r in rules" :key="r.id" removable class="chip" @click="onChip($event, r)" @remove="removeRule(r.id)">
      <span class="lbl"><i class="pi pi-filter" /> {{ describe(r) }}</span>
    </Chip>
    <Chip v-if="sorts.length" class="chip sortchip" @click="onSortChip">
      <span class="lbl"><i class="pi pi-sort-amount-down" /> {{ sorts.map(sortLabel).join('  ›  ') }}</span>
    </Chip>
    <Button label="Clear all" size="small" text severity="secondary" @click="clearAll" />
    <span v-if="measuring && measuring.done < measuring.total" class="meas"><i class="pi pi-spin pi-spinner" /> measuring images {{ measuring.done }}/{{ measuring.total }}</span>
  </div>

  <Popover ref="filterPop">
    <div class="pop">
      <Select append-to="self" :model-value="draft.field" :options="fieldOptions" option-label="label" option-value="value" :disabled="editing" @update:model-value="pickField" />
      <template v-if="draftDef">
        <Select append-to="self" v-if="draftDef.type !== 'bool'" v-model="draft.op" :options="draftOps" option-label="label" option-value="op" />
        <MultiSelect append-to="self" v-if="draftDef.type === 'multi'" v-model="draft.value" :options="draftDef.options" filter placeholder="Choose…" display="chip" class="val" />
        <ToggleSwitch v-else-if="draftDef.type === 'bool'" v-model="draft.value" />
        <InputText v-else-if="draftDef.type === 'text'" v-model="draft.value" class="val" @keyup.enter="saveFilter" />
        <template v-else-if="draftDef.type === 'date'">
          <DatePicker append-to="self" :model-value="asDate(draft.value)" date-format="yy-mm-dd" show-icon @update:model-value="(d: any) => (draft.value = dayStart(d))" />
          <DatePicker append-to="self" v-if="draft.op === 'between'" :model-value="asDate(draft.value2)" date-format="yy-mm-dd" show-icon @update:model-value="(d: any) => (draft.value2 = dayStart(d))" />
        </template>
        <template v-else>
          <InputNumber v-model="draft.value" :use-grouping="false" class="val" @keyup.enter="saveFilter" />
          <InputNumber v-if="draft.op === 'between'" v-model="draft.value2" :use-grouping="false" class="val" />
        </template>
      </template>
      <Button :label="editing ? 'Update' : 'Add filter'" size="small" icon="pi pi-check" @click="saveFilter" />
    </div>
  </Popover>

  <Popover ref="sortPop">
    <div class="pop sorts">
      <div v-for="(s, i) in sorts" :key="i" class="srow">
        <span class="n">{{ i === 0 ? 'Sort by' : 'then' }}</span>
        <Select append-to="self" :model-value="s.field" :options="fieldOptions" option-label="label" option-value="value" @update:model-value="(v: string) => setSort(i, { field: v })" />
        <Button :icon="s.dir === 'asc' ? 'pi pi-sort-amount-up-alt' : 'pi pi-sort-amount-down'" size="small" severity="secondary" :title="s.dir === 'asc' ? 'Ascending' : 'Descending'" @click="setSort(i, { dir: s.dir === 'asc' ? 'desc' : 'asc' })" />
        <Button icon="pi pi-arrow-up" size="small" text severity="secondary" :disabled="i === 0" @click="moveSort(i, -1)" />
        <Button icon="pi pi-arrow-down" size="small" text severity="secondary" :disabled="i === sorts.length - 1" @click="moveSort(i, 1)" />
        <Button icon="pi pi-times" size="small" text severity="secondary" @click="sorts = sorts.filter((_, j) => j !== i)" />
      </div>
      <Button label="Add sort level" icon="pi pi-plus" size="small" text @click="addSort" />
    </div>
  </Popover>
</template>

<style scoped>
.bar { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; flex: 1; }
.search { width: 14rem; }
.chips { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; flex-basis: 100%; }
.chip { cursor: pointer; font-size: 0.85rem; }
.lbl { display: inline-flex; gap: 0.4rem; align-items: center; padding: 0.15rem 0; }
.lbl i { font-size: 0.75rem; opacity: 0.7; }
.sortchip { background: var(--av-border); }
.meas { opacity: 0.7; font-size: 0.85rem; }
.pop { display: flex; flex-direction: column; gap: 0.6rem; min-width: 16rem; }
.val { width: 100%; }
.srow { display: flex; gap: 0.4rem; align-items: center; }
.srow .n { width: 4rem; opacity: 0.7; font-size: 0.85rem; }
</style>
