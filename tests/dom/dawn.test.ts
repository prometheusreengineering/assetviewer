// The whole app on the Dawn fixture CDN (the real Dawn provider).
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/App.vue'
import { installBitmapStubs } from '../helpers/bitmaps'
import { installDawnCdn } from '../helpers/cdnMock'
import { $, $$, loaded, mountApp, press, settle } from '../helpers/mount'
import { FakeWebGLRenderer } from '../helpers/webgl'
import { DAWN_FILES } from '../fixtures/dawn'

vi.mock('three', async (orig) => {
  const three = await orig<typeof import('three')>()
  const { FakeWebGLRenderer } = await import('../helpers/webgl')
  return { ...three, WebGLRenderer: FakeWebGLRenderer }
})

let cdn: ReturnType<typeof installDawnCdn>
beforeAll(() => {
  cdn = installDawnCdn(DAWN_FILES)
})
beforeEach(() => {
  vi.stubGlobal('fetch', cdn.fetch)
  installBitmapStubs()
  FakeWebGLRenderer.instances = []
})

const open = async (path: string) => {
  const m = await mountApp(App, { path })
  await loaded()
  return m
}
const menu = () => $$('.side nav .row').map((e) => `${e.querySelector('.label')!.firstChild!.textContent}${e.querySelector('.num') ? ` (${e.querySelector('.num')!.textContent})` : ''}`)

describe('Dawn in the app', () => {
  it('/dawn opens All; the sidebar lists the Dawn categories', async () => {
    const { router } = await open('/dawn')
    expect(router.currentRoute.value.path).toBe('/dawn/everything')
    expect(menu().slice(0, 4)).toEqual(['Outfit', 'All (17)', 'Hats (3)', 'Wings (1)'])
    expect(menu()).toContain('Armor trims (1)')
    // resources stay folded until asked for
    expect(menu()).not.toContain('Language files (1)')
    press($('button.heading'))
    await settle()
    expect(menu()).toContain('Language files (1)')
    expect(menu()).toContain('Emotes (2)')
    expect(document.title).toBe('All · Dawn Client · Asset Viewer')
  })

  it('a category grid shows its cards', async () => {
    await open('/dawn/hats')
    await settle(20)
    expect($$('.card .name').map((e) => e.textContent)).toEqual(['Test Crown', 'Test Hat', 'Test Hat Blue'])
    expect($('.toolbar .count')!.textContent).toContain('3 items')
  })
})
