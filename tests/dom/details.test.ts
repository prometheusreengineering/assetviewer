import { Mesh, type MeshLambertMaterial } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import DetailsPanel from '../../src/components/DetailsPanel.vue'
import { useOutfit } from '../../src/outfit'
import { playerEmoteId, showOnPlayer } from '../../src/skin'
import { wireframe } from '../../src/viewPrefs'
import { fakeModel, fakeProvider, ITEMS } from '../helpers/fakeProvider'
import { $, $$, byText, mountApp, press, settle } from '../helpers/mount'
import { FakeWebGLRenderer } from '../helpers/webgl'

vi.mock('three', async (orig) => {
  const three = await orig<typeof import('three')>()
  const { FakeWebGLRenderer } = await import('../helpers/webgl')
  return { ...three, WebGLRenderer: FakeWebGLRenderer }
})

beforeEach(() => {
  FakeWebGLRenderer.instances = []
  showOnPlayer.value = false
  playerEmoteId.value = null
  wireframe.value = false
})

const menuLabels = async () => {
  press(byText('Download', 'button'))
  await settle()
  return $$('.dl-label').map((e) => e.textContent)
}

async function open(item = ITEMS[0]!, provider = fakeProvider()) {
  const m = await mountApp(DetailsPanel, { props: { provider, item: null } })
  await m.wrapper.setProps({ item })
  await settle(30)
  return { ...m, provider }
}

describe('DetailsPanel: pose picker and late results', () => {
  const dressable = (extra: Record<string, unknown> = {}) => {
    const p = fakeProvider([...ITEMS, { id: 'pose1', name: 'Pose In Own Category', category: 'emote', render: '3d', fields: {} }])
    p.dressPlayer = vi.fn(async () => fakeModel())
    return Object.assign(p, extra)
  }
  // The open list only draws what is in view, and nothing has a height here.
  const poseOptions = (m: Awaited<ReturnType<typeof open>>) => ((m.wrapper.findComponent('.pose') as VueWrapper).props() as { options: { label: string }[] }).options.map((o) => o.label)

  it("offers the provider's own pose category", async () => {
    showOnPlayer.value = true
    expect(poseOptions(await open(ITEMS[0], dressable({ emoteCategory: 'emote' })))).toEqual(['Pose In Own Category'])
  })

  it("defaults to Lunar Client's category when the provider names none", async () => {
    showOnPlayer.value = true
    expect(poseOptions(await open(ITEMS[0], dressable()))).toEqual(['Emote One'])
  })

  it("offers no poses to a provider that can't pose an outfit", async () => {
    showOnPlayer.value = true
    await open(ITEMS[0], dressable({ emoteCategory: null }))
    expect($('.pose')).toBeNull()
  })

  // A pinned modal can move to another item while the first still loads.
  const deferred = <T,>() => {
    let resolve!: (v: T) => void
    let reject!: (e: unknown) => void
    const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)))
    return { promise, resolve, reject }
  }

  it('a slow image arriving after moving on is ignored', async () => {
    const provider = fakeProvider()
    const slow = deferred<string>()
    provider.imageUrl = vi.fn(() => slow.promise)
    const { wrapper } = await open(ITEMS[1], provider)
    await wrapper.setProps({ item: ITEMS[2] })
    await settle(30)
    slow.resolve('blob:stale')
    await settle(30)
    expect($('pre.code')!.textContent).toBe('{"hello": 1}')
    expect($('.stage img')).toBeNull()
  })

  it('a slow file arriving after moving on is ignored', async () => {
    const provider = fakeProvider()
    const slow = deferred<{ name: string; url: string; text: string; size: number }>()
    provider.rawFile = vi.fn(() => slow.promise)
    const { wrapper } = await open(ITEMS[2], provider)
    await wrapper.setProps({ item: ITEMS[1] })
    await settle(30)
    slow.resolve({ name: 'stale.json', url: 'u', text: 'stale', size: 5 })
    await settle(30)
    expect($('pre.code')).toBeNull()
  })

  it("an earlier item's failure doesn't show on the current one", async () => {
    const provider = fakeProvider()
    const slow = deferred<never>()
    provider.imageUrl = vi.fn(() => slow.promise)
    const { wrapper } = await open(ITEMS[1], provider)
    await wrapper.setProps({ item: ITEMS[2] })
    await settle(30)
    slow.reject(new Error('stale failure'))
    await settle(30)
    expect($('.err')).toBeNull()
  })
})

describe('DetailsPanel: giving back and exporting', () => {
  it('closing gives the WebGL context back', async () => {
    const { wrapper } = await open()
    const r = FakeWebGLRenderer.instances[0]!
    await wrapper.setProps({ item: null })
    expect(r.disposed).toBe(true)
    expect(r.forceContextLoss).toHaveBeenCalled()
  })

  it('tells the viewer when the clipboard refuses', async () => {
    const { dialog } = await import('../../src/dialogs')
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => { throw new Error('denied') }) } })
    await open()
    press(byText('Copy link', 'button'))
    await settle(10)
    expect(dialog.value?.title).toBe('Could not copy the link')
    dialog.value = undefined
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard)
    else delete (navigator as unknown as { clipboard?: unknown }).clipboard
  })
})

describe('DetailsPanel: what we added and what the provider says', () => {
  const rows = (sel: string) => $$(`${sel} .pair`).map((e) => [e.querySelector('dt')!.textContent, e.querySelector('dd')!.textContent])
  const withSource = (source: () => Promise<{ title: string; data: unknown }[]>) =>
    Object.assign(fakeProvider(), { info: () => ({ Category: 'Hats', Themes: 'Fancy', Animated: 'No' }), repeats: () => ({ Themes: 'Tags', Animated: 'Animated' }), source: vi.fn(source) })

  it('two sections; a row the provider has too is only in theirs', async () => {
    await open(ITEMS[1], withSource(async () => [{ title: 'Catalog', data: { id: 7, tags: ['FANCY'], special: false } }]))
    expect($$('.info h3').map((e) => e.textContent)).toEqual(['Added by Asset Viewer', 'From Fake'])
    // (this provider says nothing about Animated, so that one is ours)
    expect(rows('.ours')).toEqual([['Category', 'Hats'], ['Animated', 'No']])
    expect($$('.theirs h4').map((e) => e.textContent)).toEqual(['Catalog'])
    expect(rows('.theirs')).toEqual([['ID', '7'], ['Tags', 'FANCY'], ['Special', 'No']])
  })

  it("says so when the provider's data can't be read, and then shows all of ours", async () => {
    await open(ITEMS[1], withSource(async () => Promise.reject(new Error('offline'))))
    expect($('.theirs')!.textContent).toContain('could not be loaded')
    expect(rows('.ours').map(([k]) => k)).toEqual(['Category', 'Themes', 'Animated'])
  })

  it('a late answer for the item before is ignored', async () => {
    let answer!: (g: { title: string; data: unknown }[]) => void
    const provider = withSource(() => new Promise((r) => (answer = r)))
    const { wrapper } = await open(ITEMS[1], provider)
    const late = answer
    provider.source = vi.fn(async () => [{ title: 'Second', data: { id: 2 } }])
    await wrapper.setProps({ item: ITEMS[2]! })
    await settle(30)
    late([{ title: 'First', data: { id: 1 } }])
    await settle(30)
    expect($$('.theirs h4').map((e) => e.textContent)).toEqual(['Second'])
  })
})

describe('DetailsPanel', () => {
  it('3D: loads the model into its own renderer with info rows and a download menu', async () => {
    const { provider } = await open()
    expect(provider.loadModel).toHaveBeenCalledWith(ITEMS[0])
    expect(provider.ensureDimensions).toHaveBeenCalled()
    expect($('.details .title')!.textContent).toBe('Model One')
    expect(FakeWebGLRenderer.instances).toHaveLength(1)
    expect($('.canvas canvas')).toBe(FakeWebGLRenderer.instances[0]!.domElement)
    await vi.waitFor(() => expect(FakeWebGLRenderer.instances[0]!.render).toHaveBeenCalled())
    expect($$('.info dt').map((e) => e.textContent)).toEqual(['Type', 'Name', 'Triangles', 'Files', 'Files together'])
    expect($$('.info h3').map((e) => e.textContent)).toEqual(['Added by Asset Viewer'])
    // one source file: offered as is, plus GLB
    expect(await menuLabels()).toEqual(['WEBP (.webp)', 'GLB (.glb)'])
    expect($('.help')).toBeTruthy()
  })

  it('several source files are offered as a ZIP listing their extensions', async () => {
    const provider = fakeProvider()
    provider.loadModel = vi.fn(async () => fakeModel({ files: [{ name: 'a.geo.json', data: new Uint8Array() }, { name: 'a.webp', data: new Uint8Array() }, { name: 'b.json', data: new Uint8Array() }] }))
    await open(ITEMS[0], provider)
    expect(await menuLabels()).toEqual(['ZIP (.json, .webp)', 'GLB (.glb)'])
  })

  it('image items show the image and offer the original file', async () => {
    const { provider } = await open(ITEMS[1])
    expect(provider.imageUrl).toHaveBeenCalledWith(ITEMS[1])
    expect(provider.imageFrames).toHaveBeenCalled()
    expect(FakeWebGLRenderer.instances).toHaveLength(0)
    expect(await menuLabels()).toEqual(['PNG (.png)'])
  })

  it('files show their text (or a binary note)', async () => {
    const { provider } = await open(ITEMS[2])
    expect(provider.rawFile).toHaveBeenCalled()
    expect($('pre.code')!.textContent).toBe('{"hello": 1}')
    expect(await menuLabels()).toEqual(['JSON (.json)'])
    const bin = fakeProvider()
    bin.rawFile = vi.fn(async () => ({ name: 'index', url: 'u', size: 2048 }))
    await open(ITEMS[2], bin)
    expect($$('pre.code').at(-1)!.textContent).toBe('Binary file, 2.00 KB. Use the download button.')
  })

  it('the animation picker shows only with states besides idle/main', async () => {
    const provider = fakeProvider()
    provider.loadModel = vi.fn(async () => fakeModel({ states: ['idle', 'main'], state: 'idle' }))
    const a = await open(ITEMS[0], provider)
    expect($$('.options .state')).toHaveLength(0)
    a.wrapper.unmount()
    const p2 = fakeProvider()
    const model = fakeModel({ states: ['idle', 'elytra'], state: 'idle' })
    p2.loadModel = vi.fn(async () => model)
    await open(ITEMS[0], p2)
    expect($$('.options .state')).toHaveLength(1)
    expect($('.options .state')!.textContent).toContain('Idle')
  })

  it('emotes get play/pause and a scrubber driving the timeline', async () => {
    const provider = fakeProvider()
    const timeline = { duration: 2, time: 0, paused: false, seek: vi.fn() }
    provider.loadModel = vi.fn(async () => fakeModel({ timeline }))
    const emote = { ...ITEMS[3]!, thumb: undefined }
    await open(emote, provider)
    expect($('.time')!.textContent).toBe('0.0 / 2.0 s')
    press($('button[title="Pause"]'))
    await nextTick()
    expect(timeline.paused).toBe(true)
    expect($('button[title="Play"]')).toBeTruthy()
    // emotes can't be worn
    expect(byText('On player', 'label')).toBeUndefined()
  })

  it('"On player" dresses a player instead and offers emote poses', async () => {
    const provider = fakeProvider()
    provider.dressPlayer = vi.fn(async () => fakeModel())
    await open(ITEMS[0], provider)
    expect(byText('On player', 'label')).toBeTruthy()
    showOnPlayer.value = true
    await settle(30)
    expect(provider.dressPlayer).toHaveBeenCalledWith([ITEMS[0]], undefined)
    expect($('.pose')).toBeTruthy()
    playerEmoteId.value = 'e1'
    await settle(30)
    expect(provider.dressPlayer).toHaveBeenLastCalledWith([ITEMS[0]], ITEMS[3])
  })

  it('wireframe applies to the model and follows the toggle', async () => {
    const provider = fakeProvider()
    const model = fakeModel()
    provider.loadModel = vi.fn(async () => model)
    wireframe.value = true
    await open(ITEMS[0], provider)
    const mat = (model.object.children[0] as Mesh).material as MeshLambertMaterial
    expect(mat.wireframe).toBe(true)
    wireframe.value = false
    await nextTick()
    expect(mat.wireframe).toBe(false)
  })

  it('grows to a large view and back; Escape steps back before it closes a sheet', async () => {
    const { wrapper } = await open()
    const esc = async () => (dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), await nextTick())
    expect($('.details .close')).toBeNull()
    await wrapper.setProps({ sheet: true })
    press($('.expand'))
    await nextTick()
    expect($('.details')!.classList.contains('expanded')).toBe(true)
    expect(wrapper.emitted('expand')).toEqual([[true]])
    await esc()
    expect($('.details')!.classList.contains('expanded')).toBe(false)
    expect(wrapper.emitted('close')).toBeUndefined()
    await esc()
    expect(wrapper.emitted('close')).toHaveLength(1)
    press($('.details .close'))
    expect(wrapper.emitted('close')).toHaveLength(2)
  })

  it('Wear puts it on, and takes it off again; an emote becomes the pose', async () => {
    const provider = fakeProvider()
    provider.dressPlayer = vi.fn(async () => fakeModel())
    provider.categories = () => [{ id: 'hat', label: 'Hats', icon: '', count: 1, group: 'Cosmetics (3D)' }]
    const { wrapper, router } = await open(ITEMS[0], provider)
    press($('.wear'))
    await settle()
    expect(useOutfit(provider).outfit.value).toEqual({ hat: 'm1' })
    expect($('.wear')!.textContent).toBe('Take off')
    press($('.wear'))
    await settle()
    expect(useOutfit(provider).outfit.value).toEqual({})
    await wrapper.setProps({ item: ITEMS[3]! })
    await settle(30)
    expect($('.wear')).toBeNull()
    press(byText('Use as pose', 'button'))
    await settle()
    expect(useOutfit(provider).emoteId.value).toBe('e1')
    expect(router.currentRoute.value.path).toBe('/lunar/outfit')
  })

  it('switching items drops the old model and keeps the renderer', async () => {
    const provider = fakeProvider()
    const first = fakeModel()
    provider.loadModel = vi.fn().mockResolvedValueOnce(first).mockResolvedValue(fakeModel())
    const { wrapper } = await open(ITEMS[0], provider)
    await wrapper.setProps({ item: { ...ITEMS[0]!, id: 'm9', name: 'Other' } })
    await settle(30)
    expect(first.dispose).toHaveBeenCalled()
    expect(FakeWebGLRenderer.instances).toHaveLength(1)
    expect(FakeWebGLRenderer.instances[0]!.disposed).toBe(false)
    await wrapper.setProps({ item: null })
    await settle()
    expect(FakeWebGLRenderer.instances[0]!.disposed).toBe(true)
  })

  it('a deep-linked item opens on mount; a load error is shown', async () => {
    const provider = fakeProvider()
    provider.loadModel = vi.fn(async () => {
      throw new Error('broken model')
    })
    await mountApp(DetailsPanel, { props: { provider, item: ITEMS[0]! } })
    await settle(30)
    expect(provider.loadModel).toHaveBeenCalled()
    expect($('.err')!.textContent).toContain('broken model')
  })

  it('copy link names the item, also one the address does not have', async () => {
    const write = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true })
    await open()
    press(byText('Copy link', 'button'))
    await settle()
    expect(write).toHaveBeenCalledWith(expect.stringMatching(/\/lunar\/hat\?item=m1$/))
    expect(byText('Copied', 'button')).toBeTruthy()
  })
})
