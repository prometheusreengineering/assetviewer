import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it } from 'vitest'
import ItemPicker from '../../src/components/ItemPicker.vue'
import { fakeProvider } from '../helpers/fakeProvider'

const KEY = 'assetviewer.outfit.picker'
const show = () => {
  const w = mount(ItemPicker, { props: { provider: fakeProvider(), category: 'none', label: 'Hats' }, attachTo: document.body, global: { stubs: { CardGrid: true } } })
  const grip = w.find('.grip')
  const at = (type: string, y: number) => grip.element.dispatchEvent(new PointerEvent(type, { clientY: y, pointerId: 1, bubbles: true }))
  return { w, grip, at, height: () => Math.round(w.element.getBoundingClientRect().height) }
}
beforeEach(() => {
  localStorage.clear()
  // No real pointer behind the events, so there is nothing to capture.
  HTMLElement.prototype.setPointerCapture = () => {}
})
afterEach(() => localStorage.clear())

it('the item list is resized by its top edge, remembered and reset', async () => {
  const a = show()
  const usual = a.height()
  a.at('pointerdown', 500)
  a.at('pointermove', 440)
  a.at('pointerup', 440)
  await a.w.vm.$nextTick()
  expect(a.height()).toBe(usual + 60)
  // let go: moving on does nothing
  a.at('pointermove', 300)
  await a.w.vm.$nextTick()
  expect(a.height()).toBe(usual + 60)
  a.w.unmount()

  const b = show()
  expect(b.height()).toBe(usual + 60)
  await b.grip.trigger('keydown', { key: 'ArrowDown' })
  expect(b.height()).toBe(usual + 20)
  await b.grip.trigger('dblclick')
  expect(b.height()).toBe(usual)
  expect(localStorage.getItem(KEY)).toBeNull()
  b.w.unmount()
})

it('leaves room for the player, and never less than a row', async () => {
  const a = show()
  a.at('pointerdown', 500)
  a.at('pointermove', -5000)
  await a.w.vm.$nextTick()
  expect(a.height()).toBe(Math.max(200, innerHeight - 260))
  a.at('pointermove', 9000)
  await a.w.vm.$nextTick()
  expect(a.height()).toBe(200)
  a.w.unmount()
})
