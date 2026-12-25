import '@fontsource-variable/space-grotesk'
import 'primeicons/primeicons.css'
import PrimeVue from 'primevue/config'
import { createApp } from 'vue'
import App from './App.vue'
import { preset } from './preset'
import { router } from './router'
import './style.css'
import './theme'

createApp(App)
  .use(PrimeVue, {
    license: import.meta.env.PRIMEUI_LICENSE,
    theme: { preset, options: { darkModeSelector: '.app-dark' } },
  })
  .use(router)
  .mount('#app')
