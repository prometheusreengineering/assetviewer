<script setup lang="ts">
import { ref } from 'vue'
import BookmarkButton from './BookmarkButton.vue'
import CollectionPanel from './CollectionPanel.vue'

// A bookmark button with a collection panel of its own (the details panel); cards share one panel instead.
defineProps<{ provider: string; itemId: string; wide?: boolean }>()
const panel = ref<InstanceType<typeof CollectionPanel>>()
</script>

<template>
  <span class="wrap" @click.stop>
    <BookmarkButton :provider="provider" :item-id="itemId" :wide="wide" @click="(e: Event) => panel?.toggle(e, itemId)" />
    <CollectionPanel ref="panel" :provider="provider" />
  </span>
</template>

<style scoped>
.wrap { display: grid; min-width: 0; }
</style>
