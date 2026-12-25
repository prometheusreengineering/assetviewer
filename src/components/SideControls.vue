<script setup lang="ts">
import { ref, watch } from 'vue'
import { skinName } from '../skin'
import { dark } from '../theme'

// Global player name: its skin is used by emotes and the "show on player" views.
const player = ref(skinName.value)
watch(skinName, (v) => (player.value = v))
const applyPlayer = () => (skinName.value = player.value.trim())
</script>

<template>
  <div class="controls">
    <label class="player" title="Minecraft username: its skin is used on emotes and on the player (loaded from mc-heads.net). Empty = placeholder skin.">
      <i class="pi pi-user" />
      <input v-model="player" placeholder="Player name" aria-label="Player name" spellcheck="false" autocomplete="off" @keyup.enter="applyPlayer" @blur="applyPlayer" />
    </label>
    <button type="button" class="btn square" :title="dark ? 'Switch to light mode' : 'Switch to dark mode'" :aria-label="dark ? 'Light mode' : 'Dark mode'" @click="dark = !dark"><i :class="dark ? 'pi pi-sun' : 'pi pi-moon'" /></button>
  </div>
</template>

<style scoped>
.controls { display: flex; align-items: center; gap: 0.4rem; }
.player { display: flex; align-items: center; gap: 0.6rem; flex: 1; min-width: 0; height: 2.6rem; padding: 0 0.8rem; border-radius: 11px; background: var(--av-card); }
.player:focus-within { outline: 2px solid var(--p-primary-color); }
.player .pi { color: var(--av-mute); font-size: 0.9rem; }
.player input { width: 100%; min-width: 0; padding: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; font-size: 0.9rem; }
.player input::placeholder { color: var(--av-mute); }
</style>
