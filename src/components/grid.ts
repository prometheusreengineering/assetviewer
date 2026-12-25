import { shallowRef, type Component } from 'vue'
import { lazy } from '../lazy'

/** The grid and three.js with it, once downloaded. */
export const Grid = shallowRef<Component>()
export const loadGrid = lazy(async () => void (Grid.value ??= (await import('./CosmeticGrid.vue')).default))
