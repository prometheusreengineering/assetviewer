// Badlion Client in the app: the setup panel, with and without the optional dumps.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/App.vue'
import { badlionProvider } from '../../src/providers/badlion'
import { badlionJars, pickedFolder } from '../fixtures/badlion'
import { installBitmapStubs } from '../helpers/bitmaps'
import { $, $$, byText, loaded, mountApp, press, settle } from '../helpers/mount'
import { FakeWebGLRenderer } from '../helpers/webgl'

vi.mock('three', async (orig) => {
  const three = await orig<typeof import('three')>()
  const { FakeWebGLRenderer } = await import('../helpers/webgl')
  return { ...three, WebGLRenderer: FakeWebGLRenderer }
})

beforeEach(async () => {
  installBitmapStubs()
  vi.stubGlobal('caches', undefined)
  FakeWebGLRenderer.instances = []
  await badlionProvider.setup!.disconnect()
})

const inputs = () => $$<HTMLInputElement>('.setup input[type=file]')
const pick = async (input: HTMLInputElement, files: File[]) => {
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  input.dispatchEvent(new Event('change'))
  await settle()
}
const go = () => byText('Show my cosmetics', 'button')!
const names = async () => {
  await settle(20)
  return $$('.card .name').map((e) => e.textContent)
}

describe('Badlion Client setup', () => {
  it('needs only the asset files; the dumps are optional', async () => {
    await mountApp(App, { path: '/badlion/hat' })
    await loaded()
    expect($('.setup h1')!.textContent).toBe('Badlion Client cosmetics from your own files')
    expect($$('.setup .path').map((e) => e.textContent)).toEqual(['%APPDATA%\\.minecraft\\assets\\blclient\\objects', '%APPDATA%\\.minecraft\\prometheus\\badlion\\dumps'])
    expect(go().hasAttribute('disabled')).toBe(true)
    await pick(inputs()[0]!, pickedFolder('objects', badlionJars()))
    expect(go().hasAttribute('disabled')).toBe(false)
    go().click()
    await settle(60)
    await vi.waitFor(() => expect($('.setup')).toBeNull())
    expect(await names()).toEqual(['Test Hat'])
    // one without a model is no 3D item
    expect(badlionProvider.items('hat').map((i) => i.name)).toEqual(['Lost Hat', 'Test Hat'])
  })
  it('takes the dumps too, and shows how big a kept copy would be', async () => {
    await mountApp(App, { path: '/badlion/hat' })
    await loaded()
    await pick(inputs()[0]!, pickedFolder('objects', badlionJars()))
    await pick(inputs()[1]!, pickedFolder('dumps', { 'HAT/2.json': JSON.stringify({ cosmeticId: 2, name: 'Found Hat' }) }))
    const remember = $<HTMLInputElement>('.setup .remember input')!
    remember.click()
    await settle(30)
    expect($('.setup .remember')!.textContent).toMatch(/keeps a copy of .*[KM]B/)
    remember.click()
    await settle(10)
    go().click()
    await settle(60)
    expect(badlionProvider.items('hat').map((i) => i.name)).toEqual(['Found Hat', 'Test Hat'])
  })
  it('a wrong folder is explained in the panel', async () => {
    await mountApp(App, { path: '/badlion/hat' })
    await loaded()
    await pick(inputs()[0]!, [new File(['x'], 'notes.txt')])
    press(go())
    await settle(30)
    expect($('.setup .msg')!.textContent).toContain('no .jar files')
    expect($('.setup')).not.toBeNull()
  })
})
