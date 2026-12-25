import { ref, watch } from 'vue'

// Dark unless the viewer switched; PrimeVue's `.app-dark` selector on <html> switches its palette.
// Not the older `assetviewer.theme`: that also held the system's preference, which nobody had picked here.
const KEY = 'assetviewer.colours'
let initial = true
try {
  initial = localStorage.getItem(KEY) !== 'light'
} catch {
  /* storage blocked */
}
export const dark = ref(initial)

watch(dark, (d) => document.documentElement.classList.toggle('app-dark', d), { immediate: true })
watch(dark, (d) => {
  try {
    localStorage.setItem(KEY, d ? 'dark' : 'light')
  } catch {
    /* ignore */
  }
})
