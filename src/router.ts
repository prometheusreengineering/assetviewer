import { createRouter, createWebHashHistory } from 'vue-router'
import HomeView from './components/HomeView.vue'
import ProviderView from './views/ProviderView.vue'

// Hash history: the server only ever has to serve the one page.
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', component: HomeView },
    // Each provider used to have a home page of its own.
    { path: '/:provider(all|lunar|dawn|essential|polyplus|laby|badlion)/home', redirect: '/' },
    { path: '/:provider(all|lunar|dawn|essential|polyplus|laby|badlion)/:category?', component: ProviderView, props: true },
    // Anything else would render nothing.
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
