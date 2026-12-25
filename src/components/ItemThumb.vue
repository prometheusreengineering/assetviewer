<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { injectMinis } from '../minis'
import type { CosmeticItem, CosmeticProvider, LoadedModel } from '../providers/types'

// A small preview beside text: the turning model, or the flat image. An icon stands in until (or unless) there is one.
// `first`: draw it before the others.
// `model`: any other model in place of an item's (the dressed player).
const props = defineProps<{ provider: CosmeticProvider; item?: CosmeticItem; icon?: string; first?: boolean; model?: { id: string; load: () => Promise<LoadedModel> } }>()
const minis = injectMinis()
const el = ref<HTMLElement>()
const src = ref('')
const drawn = ref(false)
let turn = 0

async function show() {
  const mine = ++turn
  const it = props.item
  drawn.value = false
  src.value = ''
  if (!el.value) return
  const model = props.model ?? (it?.render === '3d' && !it.thumb ? { id: `${props.provider.id}:${it.id}`, load: () => props.provider.loadModel(it) } : undefined)
  if (model && minis) {
    const ok = await minis.show(el.value, model.id, model.load, props.first)
    if (mine === turn) drawn.value = ok
    return
  }
  minis?.hide(el.value)
  if (!it) return
  // Animated ones are strips of frames: too much for this size.
  if ((it.render !== 'image' && it.thumb !== 'image') || it.fields.animated) return
  const url = await props.provider.imageUrl(it).catch(() => '')
  if (mine === turn) src.value = url
}
onMounted(show)
watch(() => props.model?.id ?? props.item?.id, show)
onBeforeUnmount(() => {
  turn++
  if (el.value) minis?.hide(el.value)
})
</script>

<template>
  <span ref="el" class="thumb" aria-hidden="true">
    <img v-if="src" :src="src" alt="" @error="src = ''" />
    <i v-else-if="!drawn" :class="['pi', icon ?? 'pi-box']" />
  </span>
</template>

<style scoped>
.thumb { display: grid; place-items: center; flex: none; overflow: hidden; color: var(--av-mute); }
.thumb img { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; }
</style>
