import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { iconSubset } from './scripts/iconSubset.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), iconSubset(fileURLToPath(new URL('./src', import.meta.url)))],
  // PRIMEUI_LICENSE from .env is read at build time and embedded in the bundle.
  envPrefix: ['VITE_', 'PRIMEUI_'],
  // Neither the Dawn CDN nor PolyPlus's catalog sends CORS headers; production goes through worker/, dev through this.
  // Only these addresses: /dawn/hats is a page.
  server: {
    proxy: {
      '^/dawn/(assets_index\\.json|game/)': { target: 'https://assets.dawn.gg', changeOrigin: true, rewrite: (p) => p.replace(/^\/dawn\//, '/assets/') },
      '^/polyplus/cosmetics$': { target: 'https://plus.polyfrost.org', changeOrigin: true, rewrite: (p) => p.replace(/^\/polyplus/, '') },
    },
  },
})
