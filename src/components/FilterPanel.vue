<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { stageOf } from '../detailFields'
import { OPS, toArray, type Rule, type SortKey } from '../filtering'
import type { FieldDef } from '../providers/types'

// Opens under the header, beside the cards it acts on: pick a field on the left, say what it should be in the middle,
// choose the order on the right. Everything applies as it is changed.
const props = defineProps<{ fields: FieldDef[] }>()
const rules = defineModel<Rule[]>('rules', { required: true })
const sorts = defineModel<SortKey[]>('sorts', { required: true })
const field = defineModel<string>('field', { required: true })
defineEmits<{ close: [] }>()

const byKey = computed(() => new Map(props.fields.map((f) => [f.key, f])))
const def = computed(() => byKey.value.get(field.value) ?? props.fields[0])
/** Some details take a while to read for a whole page. */
const hint = computed(() =>
  !def.value?.lazy ? '' : stageOf(def.value.key) === 'models' ? 'Every model on this page is loaded for this once you use it, which can take a while.' : stageOf(def.value.key) === 'files' ? 'Reading a small file of every item on this page.' : '',
)
const countOf = (key: string) => rules.value.filter((r) => r.field === key).length

// ---- the two lists of fields ----
// Every detail is a field, so the lists are long: a search each, and headings.
const MANY = 14
const findField = ref('')
const findOrder = ref('')
function grouped(q: string, first: (f: FieldDef) => boolean) {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const hit = (f: FieldDef) => words.every((w) => `${f.label} ${f.group ?? ''}`.toLowerCase().includes(w))
  const out = new Map<string, FieldDef[]>()
  for (const f of props.fields) {
    if (!hit(f)) continue
    // What is in use stands at the top, not somewhere down the list.
    const g = first(f) ? '' : (f.group ?? '')
    if (!out.has(g)) out.set(g, [])
    out.get(g)!.push(f)
  }
  return [...out].sort(([a], [b]) => Number(b === '') - Number(a === '')).map(([title, list]) => ({ title, list }))
}
const toFilter = computed(() => grouped(findField.value, (f) => countOf(f.key) > 0))
const toSort = computed(() => grouped(findOrder.value, (f) => level(f.key) >= 0))

// ---- conditions ----
// Rules can also come from a link, so new ids continue after the existing ones.
const nextId = () => Math.max(0, ...rules.value.map((r) => r.id)) + 1
/** A condition without a value yet. It becomes a rule (with the same id, so the input keeps its focus) once it has one. */
const draft = ref<Rule>()
const blank = (d: FieldDef): Rule => ({ id: nextId(), field: d.key, op: OPS[d.type][0]!.op, value: d.type === 'multi' ? [] : d.type === 'text' ? '' : null })
const conditions = computed(() => {
  const mine = rules.value.filter((r) => r.field === def.value?.key)
  return draft.value && draft.value.field === def.value?.key && !mine.some((r) => r.id === draft.value!.id) ? [...mine, draft.value] : mine
})
watch(
  // Also when the last rule of the field is removed by its chip.
  [def, () => conditions.value.length],
  () => {
    if (def.value && !conditions.value.length) draft.value = blank(def.value)
  },
  { immediate: true },
)
const empty = (r: Rule) => r.value === null || r.value === undefined || r.value === '' || (Array.isArray(r.value) && !r.value.length)
const another = computed(() => !!def.value && def.value.type !== 'bool' && conditions.value.every((r) => !empty(r)))
function change(rule: Rule, patch: Partial<Rule>) {
  const next = { ...rule, ...patch }
  if (next.op !== 'between') delete next.value2
  const known = rules.value.some((r) => r.id === rule.id)
  if (empty(next)) {
    draft.value = next
    if (known) rules.value = rules.value.filter((r) => r.id !== rule.id)
  } else rules.value = known ? rules.value.map((r) => (r.id === rule.id ? next : r)) : [...rules.value, next]
}
function remove(rule: Rule) {
  if (draft.value?.id === rule.id) draft.value = undefined
  rules.value = rules.value.filter((r) => r.id !== rule.id)
}

const text = (e: Event) => (e.target as HTMLInputElement).value
const number = (e: Event) => (text(e) === '' || isNaN(Number(text(e))) ? null : Number(text(e)))
// Dates are whole days in UTC, like the ones in the catalogs.
const day = (ms: unknown) => (typeof ms === 'number' && Math.abs(ms) < 8.64e15 ? new Date(ms).toISOString().slice(0, 10) : '')
const time = (e: Event) => (text(e) ? Date.parse(text(e)) : null)

// The values of a list field: ticked ones first, and as many as can be looked through.
const MOST = 60
const find = ref('')
watch(field, () => (find.value = ''))
function choices(r: Rule) {
  // A linked rule's value may not suit its field (a text op on a list field).
  const on = toArray(r.value)
  const q = find.value.trim().toLowerCase()
  const rest = (def.value?.options ?? []).filter((o) => !on.includes(o) && o.toLowerCase().includes(q))
  return { on, rest: rest.slice(0, MOST), more: rest.length - MOST }
}
function tick(r: Rule, option: string) {
  const on = toArray(r.value)
  change(r, { value: on.includes(option) ? on.filter((o) => o !== option) : [...on, option], ...(OPS.multi.some((o) => o.op === r.op) ? {} : { op: 'any' }) })
}

// ---- order ----
const level = (key: string) => sorts.value.findIndex((s) => s.field === key)
const WORDS = {
  text: ['A to Z', 'Z to A'],
  multi: ['A to Z', 'Z to A'],
  number: ['Low to high', 'High to low'],
  date: ['Oldest first', 'Newest first'],
  bool: ['No first', 'Yes first'],
}
const direction = (f: FieldDef) => WORDS[f.type][sorts.value[level(f.key)]?.dir === 'asc' ? 0 : 1]
/** The first press sorts by it (after what is there already), the next ones turn it around. */
function order(f: FieldDef) {
  if (level(f.key) < 0) sorts.value = [...sorts.value, { field: f.key, dir: f.type === 'text' || f.type === 'multi' ? 'asc' : 'desc' }]
  else sorts.value = sorts.value.map((s) => (s.field === f.key ? { ...s, dir: s.dir === 'asc' ? 'desc' : 'asc' } : s))
}
const unsort = (key: string) => (sorts.value = sorts.value.filter((s) => s.field !== key))
</script>

<template>
  <div class="filters" role="region" aria-label="Filter and sort" @keydown.esc.stop.prevent="$emit('close')">
    <section class="col by">
      <h2>Filter by</h2>
      <input v-if="fields.length > MANY" v-model="findField" type="search" class="in seek" placeholder="Find a detail" aria-label="Find a detail to filter by" />
      <div class="list">
        <template v-for="g in toFilter" :key="g.title">
          <h3 v-if="g.title">{{ g.title }}</h3>
          <button v-for="f in g.list" :key="f.key" type="button" class="line" :class="{ on: f.key === def?.key }" :aria-pressed="f.key === def?.key" :title="f.label" @click="field = f.key">
            <span class="what">{{ f.label }}</span><span v-if="countOf(f.key)" class="mark" :aria-label="`${countOf(f.key)} set`">{{ countOf(f.key) }}</span>
          </button>
        </template>
        <p v-if="!toFilter.length" class="more">Nothing matches.</p>
      </div>
    </section>

    <section v-if="def" class="col edit">
      <h2>{{ def.label }}</h2>
      <div class="list">
        <p v-if="hint" class="more hint">{{ hint }}</p>
        <div v-for="r in conditions" :key="r.id" class="cond">
          <div v-if="def.type === 'bool'" class="seg" role="group" :aria-label="def.label">
            <button type="button" :aria-pressed="typeof r.value !== 'boolean'" @click="change(r, { value: null })">Either</button>
            <button type="button" :aria-pressed="r.value === true" @click="change(r, { op: 'is', value: true })">Yes</button>
            <button type="button" :aria-pressed="r.value === false" @click="change(r, { op: 'is', value: false })">No</button>
          </div>
          <template v-else>
            <div class="head">
              <div class="seg" role="group" aria-label="Condition">
                <button v-for="o in OPS[def.type]" :key="o.op" type="button" :aria-pressed="r.op === o.op" @click="change(r, { op: o.op })">{{ o.label }}</button>
              </div>
              <button v-if="conditions.length > 1" type="button" class="drop" title="Remove this condition" aria-label="Remove this condition" @click="remove(r)"><i class="pi pi-times" /></button>
            </div>
            <input v-if="def.type === 'text'" type="text" class="in" :value="r.value" placeholder="Any text" :aria-label="def.label" @input="change(r, { value: text($event) })" />
            <div v-else-if="def.type === 'number'" class="range">
              <input type="number" class="in" :value="r.value" placeholder="Number" :aria-label="def.label" @input="change(r, { value: number($event) })" />
              <template v-if="r.op === 'between'"><span>and</span><input type="number" class="in" :value="r.value2" placeholder="Number" :aria-label="`${def.label}, other end`" @input="change(r, { value2: number($event) ?? undefined })" /></template>
            </div>
            <div v-else-if="def.type === 'date'" class="range">
              <input type="date" class="in" :value="day(r.value)" :aria-label="def.label" @input="change(r, { value: time($event) })" />
              <template v-if="r.op === 'between'"><span>and</span><input type="date" class="in" :value="day(r.value2)" :aria-label="`${def.label}, other end`" @input="change(r, { value2: time($event) ?? undefined })" /></template>
            </div>
            <template v-else>
              <input v-if="(def.options?.length ?? 0) > 14" v-model="find" type="search" class="in" placeholder="Find a value" aria-label="Find a value" />
              <div class="opts">
                <button v-for="o in choices(r).on" :key="o" type="button" class="opt on" aria-pressed="true" @click="tick(r, o)">{{ o }}</button>
                <button v-for="o in choices(r).rest" :key="o" type="button" class="opt" aria-pressed="false" @click="tick(r, o)">{{ o }}</button>
                <span v-if="choices(r).more > 0" class="more">and {{ choices(r).more.toLocaleString() }} more</span>
              </div>
            </template>
          </template>
        </div>
        <button v-if="another" type="button" class="add" @click="draft = blank(def)"><i class="pi pi-plus" />Another condition</button>
      </div>
    </section>

    <section class="col order">
      <h2>Sort by</h2>
      <input v-if="fields.length > MANY" v-model="findOrder" type="search" class="in seek" placeholder="Find a detail" aria-label="Find a detail to sort by" />
      <div class="list">
        <template v-for="g in toSort" :key="g.title">
        <h3 v-if="g.title">{{ g.title }}</h3>
        <div v-for="f in g.list" :key="f.key" class="line sort" :class="{ on: level(f.key) >= 0 }" :title="f.label">
          <button type="button" class="turn" :aria-pressed="level(f.key) >= 0" @click="order(f)">
            <span v-if="sorts.length > 1 && level(f.key) >= 0" class="mark">{{ level(f.key) + 1 }}</span>
            <span class="what">{{ f.label }}</span>
            <span v-if="level(f.key) >= 0" class="dir">{{ direction(f) }}</span>
          </button>
          <button v-if="level(f.key) >= 0" type="button" class="drop" :title="`Don't sort by ${f.label}`" :aria-label="`Don't sort by ${f.label}`" @click="unsort(f.key)"><i class="pi pi-times" /></button>
        </div>
        </template>
        <p v-if="!toSort.length" class="more">Nothing matches.</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.filters { display: grid; grid-template-columns: 16rem minmax(0, 1fr) 18rem; height: min(22rem, 50vh); }
.col { min-width: 0; min-height: 0; display: flex; flex-direction: column; border-right: 1px solid var(--av-border); }
.col:last-child { border-right: 0; }
h2 { margin: 0; padding: 0.8rem 1rem 0.4rem; font-size: 0.8rem; font-weight: 450; color: var(--av-mute); }
.list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 0.5rem 0.6rem; }
h3 { margin: 0.7rem 0 0.2rem; padding: 0 0.5rem; font-size: 0.75rem; font-weight: 450; color: var(--av-mute); overflow-wrap: anywhere; }
.in.seek { flex: none; width: auto; height: 2.1rem; margin: 0 1rem 0.4rem; font-size: 0.85rem; }
.hint { margin: 0 0 0.7rem; }
.edit .list { padding: 0.2rem 1rem 0.9rem; }
.line { display: flex; align-items: center; gap: 0.5rem; width: 100%; min-height: 2rem; padding: 0 0.5rem; border: 0; border-radius: 9px; background: none; color: var(--av-soft); font: inherit; font-size: 0.875rem; text-align: left; cursor: pointer; }
.line:hover { background: var(--av-card); }
.line.on { background: var(--av-hover); color: var(--av-text); }
.what { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mark { flex: none; min-width: 1.2rem; padding: 0 0.3rem; border-radius: 6px; background: var(--p-primary-color); color: var(--p-primary-contrast-color); font-size: 0.72rem; font-weight: 500; line-height: 1.2rem; text-align: center; }
.sort { padding: 0; }
.turn { flex: 1; min-width: 0; display: flex; align-items: center; gap: 0.5rem; min-height: 2rem; padding: 0 0.5rem; border: 0; border-radius: 9px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.dir { flex: none; font-size: 0.8rem; color: var(--p-primary-color); }
.drop { flex: none; width: 2rem; height: 2rem; border: 0; border-radius: 9px; background: none; color: var(--av-mute); cursor: pointer; }
.drop:hover { color: var(--av-text); }
.drop .pi { font-size: 0.7rem; }
.cond { display: flex; flex-direction: column; gap: 0.7rem; }
.cond + .cond { margin-top: 0.9rem; padding-top: 0.9rem; border-top: 1px solid var(--av-border); }
.head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }
/* One control with a pressed part. */
.seg { display: inline-flex; flex-wrap: wrap; align-self: flex-start; padding: 3px; border-radius: 11px; background: var(--av-card); }
.seg button { min-width: 2.2rem; height: 1.9rem; padding: 0 0.75rem; border: 0; border-radius: 8px; background: none; color: var(--av-mute); font: inherit; font-size: 0.85rem; cursor: pointer; }
.seg button:hover { color: var(--av-text); }
.seg button[aria-pressed='true'] { background: var(--av-border); color: var(--av-text); font-weight: 500; }
.in { width: 100%; max-width: 26rem; height: 2.4rem; padding: 0 0.85rem; border: 0; border-radius: 11px; background: var(--av-card); color: var(--av-text); font: inherit; font-size: 0.9rem; }
.in::placeholder { color: var(--av-mute); }
.range { display: flex; align-items: center; gap: 0.6rem; }
.range .in { flex: 0 1 11rem; min-width: 0; }
.range span, .more { color: var(--av-mute); font-size: 0.85rem; }
.opts { display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem; }
.opt { max-width: 100%; min-height: 1.9rem; padding: 0.2rem 0.75rem; border: 0; border-radius: 9px; background: var(--av-card); color: var(--av-soft); font: inherit; font-size: 0.85rem; overflow-wrap: anywhere; text-align: left; cursor: pointer; }
.opt:hover { background: var(--av-hover); }
.opt.on { background: var(--p-primary-color); color: var(--p-primary-contrast-color); font-weight: 500; }
.add { display: inline-flex; align-items: center; gap: 0.5rem; margin-top: 0.7rem; padding: 0.3rem 0; border: 0; background: none; color: var(--av-mute); font: inherit; font-size: 0.85rem; cursor: pointer; }
.add:hover { color: var(--av-text); }
.add .pi { font-size: 0.7rem; }
button:focus-visible, .in:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -2px; }
/* No room for three columns: the lists become rows to swipe through. */
@media (max-width: 768px) {
  .filters { display: block; height: auto; max-height: 55vh; overflow-y: auto; }
  .col { border-right: 0; border-bottom: 1px solid var(--av-border); }
  .col:last-child { border-bottom: 0; }
  h3 { flex: none; align-self: center; margin: 0; }
  .by .list, .order .list { display: flex; gap: 0.25rem; overflow-x: auto; }
  .line { flex: none; width: auto; padding: 0 0.7rem; }
  .line.sort { padding: 0; }
}
</style>
