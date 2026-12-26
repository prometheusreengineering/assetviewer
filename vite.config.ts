import vue from '@vitejs/plugin-vue'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { iconSubset } from './scripts/iconSubset.ts'

/** Discord and others keep a picture for its address, so the home page's changes with what it shows. */
const versionedCard = {
  name: 'versioned-card',
  transformIndexHtml: (html: string) => {
    const v = createHash('sha1').update(readFileSync(new URL('./public/og.png', import.meta.url))).digest('hex').slice(0, 8)
    return html.replaceAll('/og.png"', `/og.png?v=${v}"`)
  },
}

/** Kept at the top of every script, minified or not. */
const banner = '/*! Asset Viewer, Copyright (c) 2026 Prometheus Reengineering. AGPL-3.0-or-later, with additional terms: https://github.com/prometheusreengineering/assetviewer/blob/main/NOTICE.md */'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), iconSubset(fileURLToPath(new URL('./src', import.meta.url))), versionedCard],
  build: { rolldownOptions: { output: { postBanner: banner } } },
  worker: { rolldownOptions: { output: { postBanner: banner } } },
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
