<script setup lang="ts">
import { ref } from 'vue'
import BookmarkButton from './BookmarkButton.vue'
import CollectionPanel from './CollectionPanel.vue'

// A bookmark button with a collection panel of its own (the preview window); cards share one panel instead.
defineProps<{ provider: string; itemId: string }>()
const panel = ref<InstanceType<typeof CollectionPanel>>()
</script>

<template>
  <span class="wrap" @click.stop>
    <BookmarkButton :provider="provider" :item-id="itemId" @click="(e: Event) => panel?.toggle(e, itemId)" />
    <CollectionPanel ref="panel" :provider="provider" />
  </span>
</template>

<style scoped>
.wrap { display: inline-flex; }
</style>
