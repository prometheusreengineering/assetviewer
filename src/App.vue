<script setup lang="ts">
import { useRoute } from 'vue-router'
import AppDialog from './components/AppDialog.vue'

const route = useRoute()
</script>

<template>
  <div class="shell">
    <router-view :key="String(route.params.provider)" />
    <AppDialog />
  </div>
</template>

<style scoped>
.shell { display: flex; flex-direction: column; height: 100%; }
</style>
