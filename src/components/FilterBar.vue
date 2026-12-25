<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { nameOfKey } from '../detailFields'
import { OPS, toArray, type Rule, type SortKey } from '../filtering'
import type { FieldDef } from '../providers/types'
import FilterPanel from './FilterPanel.vue'

// matching: how many items pass the filter.
const props = defineProps<{ fields: FieldDef[]; matching?: number; measuring?: { done: number; total: number; what?: string } }>()
// The field looked at in the open panel; undefined once it is closed.
const emit = defineEmits<{ look: [field?: string] }>()
const search = defineModel<string>('search', { required: true })
const rules = defineModel<Rule[]>('rules', { required: true })
const sorts = defineModel<SortKey[]>('sorts', { required: true })

const byKey = computed(() => new Map(props.fields.map((f) => [f.key, f])))
const open = ref(false)
const field = ref('name')
watch([open, field], () => emit('look', open.value ? field.value : undefined))
function edit(key: string) {
  field.value = key
  open.value = true
}

function fmt(v: unknown, def: FieldDef): string {
  if (def.type === 'date') return typeof v === 'number' ? new Date(v).toISOString().slice(0, 10) : '…'
  if (def.type === 'number') return v === null || v === undefined ? '…' : Number(v).toLocaleString()
  if (def.type === 'multi') return toArray(v).join(', ') || '…'
  return String(v ?? '')
}
function describe(r: Rule): string {
  const def = byKey.value.get(r.field)
  if (!def) return nameOfKey(r.field)
  if (def.type === 'bool') return `${def.label}: ${r.value ? 'yes' : 'no'}`
  const op = OPS[def.type].find((o) => o.op === r.op)?.label ?? r.op
  const v = r.op === 'between' ? `${fmt(r.value, def)} – ${fmt(r.value2, def)}` : fmt(r.value, def)
  return `${def.label} ${op} ${v}`
}

const sortLabel = (s: SortKey) => `${byKey.value.get(s.field)?.label ?? nameOfKey(s.field)} ${s.dir === 'asc' ? '↑' : '↓'}`
const clearAll = () => ((rules.value = []), (sorts.value = []), (search.value = ''))
</script>

<template>
  <div class="bar">
    <slot name="title" />
    <label class="find"><i class="pi pi-search" /><input v-model="search" type="search" placeholder="Search names" aria-label="Search names" class="search" /></label>
    <button type="button" class="btn sift" :class="{ on: rules.length || sorts.length, lift: open }" :aria-expanded="open" :disabled="!fields.length" @click="open = !open"><i class="pi pi-sliders-h" />Filter and sort<i class="pi pi-chevron-down chev" :class="{ up: open }" /></button>
    <slot />
  </div>
  <div v-if="rules.length || sorts.length || (open && measuring)" class="chips">
    <span v-for="r in rules" :key="r.id" class="chip">
      <button type="button" class="lbl" title="Change this filter" @click="edit(r.field)">{{ describe(r) }}</button>
      <button type="button" class="x" :aria-label="`Remove filter: ${describe(r)}`" @click="rules = rules.filter((x) => x.id !== r.id)"><i class="pi pi-times" /></button>
    </span>
    <span v-if="sorts.length" class="chip sortchip">
      <button type="button" class="lbl" title="Change the order" @click="open = true">Sorted by {{ sorts.map(sortLabel).join(', ') }}</button>
      <button type="button" class="x" aria-label="Remove sorting" @click="sorts = []"><i class="pi pi-times" /></button>
    </span>
    <button v-if="rules.length || sorts.length" type="button" class="clear" @click="clearAll">Clear all</button>
    <span v-if="measuring && measuring.done < measuring.total" class="meas"><i class="pi pi-spin pi-spinner" /> {{ measuring.what ?? 'measuring images' }} {{ measuring.done }}/{{ measuring.total }}</span>
    <span v-else-if="rules.length && matching !== undefined" class="meas matching">{{ matching.toLocaleString() }} {{ matching === 1 ? 'match' : 'matches' }}, shown first</span>
  </div>
  <FilterPanel v-if="open && fields.length" v-model:rules="rules" v-model:sorts="sorts" v-model:field="field" class="panel" :fields="fields" @close="open = false" />
</template>

<style scoped>
.bar { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.find { display: flex; align-items: center; gap: 0.7rem; flex: 1 1 8rem; min-width: 0; height: 2.6rem; padding: 0 0.9rem; border-radius: 11px; background: var(--av-card); }
.find:focus-within { outline: 2px solid var(--p-primary-color); }
.find .pi { font-size: 0.85rem; color: var(--av-mute); }
.search { flex: 1; min-width: 0; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 0.9rem; }
.search::placeholder { color: var(--av-mute); }
.chev { transition: transform 0.15s; }
.chev.up { transform: rotate(180deg); }
.chips { display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center; margin-top: 0.6rem; font-size: 0.85rem; }
.chip { display: inline-flex; max-width: 100%; border-radius: 9px; background: var(--av-hover); }
.chip button, .clear { min-height: 1.9rem; border: 0; border-radius: 9px; background: none; color: inherit; font: inherit; cursor: pointer; }
.lbl { min-width: 0; padding: 0 0.1rem 0 0.75rem; text-align: left; overflow-wrap: anywhere; }
.x { flex: none; width: 1.9rem; }
.x .pi { font-size: 0.65rem; color: var(--av-mute); }
.x:hover .pi { color: var(--av-text); }
.clear { padding: 0 0.6rem; color: var(--av-mute); }
.clear:hover { color: var(--av-text); }
.chip button:focus-visible, .clear:focus-visible { outline: 2px solid var(--p-primary-color); }
.meas { color: var(--av-mute); }
.matching { margin-left: auto; }
/* Reaches the edges of the header (see .toolbar in ProviderView). */
.panel { margin: var(--pad-y, 0) calc(-1 * var(--pad-x, 0px)) calc(-1 * var(--pad-y, 0px)); border-top: 1px solid var(--av-border); }
</style>
