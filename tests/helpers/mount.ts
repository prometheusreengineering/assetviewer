import Aura from '@primeuix/themes/aura'
import { flushPromises, mount, type ComponentMountingOptions } from '@vue/test-utils'
import PrimeVue from 'primevue/config'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Component } from 'vue'
import HomeView from '../../src/components/HomeView.vue'
import ProviderView from '../../src/views/ProviderView.vue'

/** The app's routes on an in-memory history. */
export function testRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: HomeView },
      { path: '/:provider(all|lunar|dawn|essential|polyplus|laby|badlion)/home', redirect: '/' },
      { path: '/:provider(all|lunar|dawn|essential|polyplus|laby|badlion)/:category?', component: ProviderView, props: true },
      { path: '/:pathMatch(.*)*', redirect: '/' },
    ],
  })
}

/** Mounts with PrimeVue (Aura) and a router at `path`, attached to the document so teleports work. */
export async function mountApp<C extends Component>(component: C, options: ComponentMountingOptions<C> & { path?: string } = {}) {
  const router = testRouter()
  await router.push(options.path ?? '/lunar/hat')
  await router.isReady()
  const host = document.createElement('div')
  document.body.appendChild(host)
  const wrapper = mount(component, {
    attachTo: host,
    ...options,
    global: {
      plugins: [[PrimeVue, { theme: { preset: Aura, options: { darkModeSelector: '.app-dark' } } }], router],
      ...options.global,
    },
  } as ComponentMountingOptions<C>)
  await flushPromises()
  return { wrapper, router }
}

/** Waits for promises and a few animation frames / timers. */
export async function settle(ms = 0) {
  await flushPromises()
  if (ms) await new Promise((r) => setTimeout(r, ms))
  await flushPromises()
}

/** Waits for the page's code and catalog, which load on demand (their placeholders are gone). */
export async function loaded() {
  for (let i = 0; i < 200 && ($('.menu-wait, .wait, .main > .center') || !$('.main > *')); i++) await settle(10)
  await settle(20)
}

/** Elements anywhere in the document (PrimeVue overlays teleport to body). */
export const $ = <E extends Element = HTMLElement>(sel: string) => document.querySelector<E>(sel)
export const $$ = <E extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll<E>(sel)]
/** The first element (in the document) whose text includes `text`. */
export function byText(text: string, sel = 'button, a, label, span, li, div') {
  return $$(sel).filter((e) => e.textContent?.includes(text)).sort((a, b) => (a.textContent?.length ?? 0) - (b.textContent?.length ?? 0))[0]
}
/** PrimeVue listens to pointer/mouse events on some controls; send the whole sequence. */
export function press(el: Element | undefined | null) {
  if (!el) throw new Error('press: no element')
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) el.dispatchEvent(new MouseEvent(t, { bubbles: true }))
  // SVG icons (PrimeVue's chip remove icon) have no click()
  if (el instanceof HTMLElement) el.click()
  else el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}
