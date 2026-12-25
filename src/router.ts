import { createRouter, createWebHistory, type Router, type RouteRecordRaw } from 'vue-router'
import HomeView from './components/HomeView.vue'
import { PROVIDER_IDS } from './providers/meta'
import ProviderView from './views/ProviderView.vue'

// worker/index.ts serves the page for these addresses (PAGE there): keep the two in step.
const provider = `/:provider(${PROVIDER_IDS.join('|')})`
export const routes: RouteRecordRaw[] = [
  { path: '/', component: HomeView },
  // Each provider used to have a home page of its own.
  { path: `${provider}/home`, redirect: '/' },
  { path: `${provider}/:page?/:item?`, name: 'page', component: ProviderView, props: true },
  // Anything else would render nothing.
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

/** Addresses used to come after a # (/#/lunar/hat?q=x): links shared back then lead to the same page. */
export function followOldLinks(router: Router) {
  router.beforeEach((to) => (to.hash.startsWith('#/') ? { ...router.resolve('/' + to.hash.replace(/^#\/+/, '')), replace: true } : undefined))
  return router
}

export const router = followOldLinks(createRouter({ history: createWebHistory(), routes }))
