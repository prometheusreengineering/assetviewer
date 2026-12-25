<script setup lang="ts">
import { computed, toRef } from 'vue'
import { rem, useVirtualRows } from '../virtualRows'
import { formatBytes } from '../format'
import type { CosmeticItem } from '../providers/types'

// Compact table alternative to the card grid: same selection and gray states, click a row to open it.
// clients: with a column for each item's provider.
const props = defineProps<{ items: CosmeticItem[]; selected: Set<string>; grayOf: (id: string) => boolean; worn?: Set<string>; clients?: boolean; opened?: string; scroller?: HTMLElement }>()
defineEmits<{ open: [item: CosmeticItem]; select: [id: string] }>()
const size = (it: CosmeticItem) => (typeof it.fields.size === 'number' && it.fields.size ? formatBytes(it.fields.size) : '')

// Only the rows in view are mounted; the spacers stand in for the others.
const ROW_REM = 2.4
const rowHeight = ROW_REM * rem()
const rows = useVirtualRows(toRef(props, 'scroller'), { rows: () => props.items.length, height: () => rowHeight, before: rowHeight })
const shown = computed(() => props.items.slice(rows.first.value, rows.last.value))
</script>

<template>
  <div class="list" :class="{ clients }">
    <div class="row head">
      <span />
      <span>Name</span>
      <span v-if="clients">Client</span>
      <span>Category</span>
      <span>Type</span>
      <span>File</span>
      <span class="num">Size</span>
    </div>
    <div :style="{ height: `${rows.first.value * rowHeight}px` }" />
    <div
      v-for="it in shown"
      :key="it.id"
      class="row"
      :class="{ selected: selected.has(it.id), gray: grayOf(it.id), opened: opened === it.id }"
      tabindex="0"
      role="button"
      :aria-label="it.name"
      @click="$emit('open', it)"
      @keydown.enter.self="$emit('open', it)"
      @keydown.space.self.prevent="$emit('open', it)"
    >
      <span @click.stop><input type="checkbox" class="tick" :checked="selected.has(it.id)" :aria-label="`Select ${it.name}`" @change="$emit('select', it.id)" /></span>
      <span class="name" :title="it.name"><span class="text">{{ it.name }}</span><small v-if="worn?.has(it.id)" class="worn">Worn</small></span>
      <span v-if="clients">{{ it.fields.provider }}</span>
      <span>{{ it.fields.category }}</span>
      <span>{{ it.fields.type }}</span>
      <span>{{ it.fields.ext }}</span>
      <span class="num">{{ size(it) }}</span>
    </div>
    <div :style="{ height: `${(items.length - rows.last.value) * rowHeight}px` }" />
  </div>
</template>

<style scoped>
.list { padding: 0 1rem 1rem; }
.row { display: grid; grid-template-columns: 2rem minmax(0, 3fr) minmax(0, 1.5fr) 5rem 5rem 7rem; gap: 0.75rem; align-items: center; height: 2.4rem; padding: 0 0.5rem; border-bottom: 1px solid var(--av-border); cursor: pointer; font-size: var(--t-md); contain: strict; }
.row:not(.head):hover, .row.opened { background: var(--av-card); }
.row.opened { box-shadow: inset 2px 0 var(--p-primary-color); }
.row.head { position: sticky; top: 0; z-index: 1; background: var(--av-bg); cursor: default; font-size: var(--t-sm); color: var(--av-mute); contain: none; }
.clients .row { grid-template-columns: 1.5rem minmax(0, 1fr) 7rem 6rem 2.5rem 2.8rem 5rem; }
.worn { flex: none; margin-left: 0.6rem; font-size: var(--t-sm); color: var(--p-primary-color); }
.row > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row .name { display: flex; }
.text { overflow: hidden; text-overflow: ellipsis; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.row.selected { background: color-mix(in srgb, var(--p-primary-color) 14%, transparent); }
.row.gray { opacity: 0.45; }
.row:focus-visible { outline: 2px solid var(--p-primary-color); outline-offset: -2px; }
/* Type and File give way to the name on a phone. */
@media (max-width: 768px) {
  .list { padding: 0.5rem; }
  .row { grid-template-columns: 2rem minmax(0, 2fr) minmax(0, 1fr) 4.5rem; gap: 0.5rem; }
  .row > :nth-child(4), .row > :nth-child(5) { display: none; }
  .clients .row { grid-template-columns: 1.5rem minmax(0, 1fr) 6.5rem 5rem; }
  .clients .row > :nth-child(4) { display: block; }
  .clients .row > :nth-child(6), .clients .row > :nth-child(7) { display: none; }
}
</style>
