// The whole app (App + ProviderView + the real Lunar provider) on the fixture CDN.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../../src/App.vue'
import { lunarProvider } from '../../src/providers/lunar'
import { clearSelection } from '../../src/selection'
import { useCollections } from '../../src/collections'
import { dialog } from '../../src/dialogs'
import { useOutfit } from '../../src/outfit'
import { installBitmapStubs } from '../helpers/bitmaps'
import { installCdn } from '../helpers/cdnMock'
import { $, $$, byText, loaded, mountApp, press, settle } from '../helpers/mount'
import { FakeWebGLRenderer } from '../helpers/webgl'
import { LUNAR_FULL } from '../fixtures/lunar'

vi.mock('three', async (orig) => {
  const three = await orig<typeof import('three')>()
  const { FakeWebGLRenderer } = await import('../helpers/webgl')
  return { ...three, WebGLRenderer: FakeWebGLRenderer }
})

let files: ReturnType<typeof installCdn>
beforeAll(() => {
  files = installCdn(LUNAR_FULL)
})
beforeEach(() => {
  // the dom setup unstubs globals after every test
  vi.stubGlobal('fetch', files.fetch)
  installBitmapStubs()
  FakeWebGLRenderer.instances = []
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  clearSelection()
  const c = useCollections('lunar')
  for (const l of [...c.all()]) l.id === 'fav' ? l.items.splice(0) : c.remove(l.id)
})

const open = async (path: string) => {
  const m = await mountApp(App, { path })
  await loaded()
  return m
}
const menu = () => $$('.side nav .row').map((e) => `${e.querySelector('.label')!.firstChild!.textContent}${e.querySelector('.num') ? ` (${e.querySelector('.num')!.textContent})` : ''}`)
const menuItem = (label: string) => $$('.side nav .row').find((e) => e.querySelector('.label')!.textContent!.startsWith(label))!
const manage = async (action: string) => {
  press(byText('Manage', '.toolbar button'))
  await settle(10)
  const item = byText(action, '.p-menu-item-content')
  if (!item) return false
  press(item)
  await settle()
  return true
}
const count = () => $('.toolbar .count')!.textContent
const cards = () => $$('.card .name').map((e) => e.textContent)
const useLunarId = (name: string | null) => lunarProvider.items('hat').find((it) => it.name === name)!.id

describe('app shell', () => {
  it('/lunar opens All; the sidebar lists the outfit, the collections, then what is 3D, 2D and files', async () => {
    const { router } = await open('/lunar')
    expect(router.currentRoute.value.path).toBe('/lunar/everything')
    const m = menu()
    expect(m.slice(0, 4)).toEqual(['Outfit', 'Favorites (0)', 'New collection', 'All (16)'])
    // most items first
    const counts = m.slice(4).map((x) => Number(/\((\d+)\)$/.exec(x)![1]))
    expect(counts).toEqual([...counts].sort((a, b) => b - a))
    expect(m.some((x) => x.startsWith('Badges'))).toBe(false)
    const heading = (label: string) => byText(label, 'button.heading')!
    expect($$('.side .heading').map((e) => e.textContent)).toEqual(['Collections', '3D', '2D', 'Files'])
    press(heading('2D'))
    await settle()
    expect(menu().some((x) => x.startsWith('Badges'))).toBe(true)
    expect(JSON.parse(localStorage.getItem('assetviewer.sidebar')!)).toMatchObject({ '3d': true, '2d': true })
    // the section of the open page folds too
    press(heading('3D'))
    press(heading('Collections'))
    await settle()
    expect(menu()).not.toContain('Favorites (0)')
    expect(menu()).not.toContain('All (16)')
    expect(heading('3D').getAttribute('aria-expanded')).toBe('false')
    expect(document.title).toBe('Lunar Client cosmetics · Asset Viewer')
  })

  it('the home button leads to the one home page, and a provider picked there opens', async () => {
    const { router } = await open('/lunar/hat')
    press($('.home-link'))
    await settle(20)
    expect(router.currentRoute.value.path).toBe('/')
    expect($('.side')).toBeNull()
    expect($$('.home .client').map((e) => e.textContent)).toEqual(['Lunar Client', 'Dawn Client', 'Essential', 'PolyPlus', 'Laby Client', 'Badlion Client'])
    press($$('.home .client')[0])
    await loaded()
    expect(router.currentRoute.value.path).toBe('/lunar/everything')
  })

  it('a search on the home page opens every client with it', async () => {
    const { router } = await open('/')
    const label = () => $('.home .go span:not(.off)')!.textContent
    expect(label()).toBe('Browse all')
    const input = $<HTMLInputElement>('.home .field input')!
    input.value = 'zzz'
    input.dispatchEvent(new Event('input'))
    await settle()
    expect(label()).toBe('Search')
    $('.home .field')!.dispatchEvent(new Event('submit', { cancelable: true }))
    await loaded()
    expect(router.currentRoute.value.fullPath).toBe('/all/everything?q=zzz')
    expect($<HTMLInputElement>('input[placeholder="Search"]')?.value).toBe('zzz')
    expect(cards().length).toBe(0)
  })

  it('a category with models and pictures has a page for each, in its own section', async () => {
    await open('/lunar/hat-2d')
    expect(count()).toBe('1 item')
    expect($('.title .text')!.textContent).toBe('Hats (2D)')
    // arriving there unfolds the section
    expect(byText('2D', 'button.heading')!.getAttribute('aria-expanded')).toBe('true')
    expect(menuItem('Hats').getAttribute('href')).toBe('/lunar/hats')
  })

  it('links from when addresses came after a # lead to the same page', async () => {
    const { router } = await open('/#/lunar/cloak?q=blue')
    expect(router.currentRoute.value.fullPath).toBe('/lunar/cloaks?q=blue')
    expect(cards()).toEqual(['Blue Cloak'])
    expect($<HTMLLinkElement>('link[rel=canonical]')!.href).toBe('https://assetviewer.prometheusreengineer.ing/lunar/cloaks')
    // also pasted into a tab that is open already, and never to another site
    await router.push('/lunar/hat#//evil.example/x')
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('links to the old home page of a provider go to the home page', async () => {
    const { router } = await open('/dawn/home')
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('essential asks for the folder of the viewer first', async () => {
    await open('/essential')
    expect($('.setup h1')!.textContent).toBe('Essential cosmetics from your own files')
    expect($('.setup')!.textContent).toContain('nothing is uploaded')
  })

  it('old all-files links redirect to everything', async () => {
    const { router } = await open('/lunar/all-files')
    expect(router.currentRoute.value.path).toBe('/lunar/everything')
  })
})

describe('links and failures', () => {
  it('an unknown address goes to the app instead of a blank page', async () => {
    const { router } = await open('/nonsense')
    expect(router.currentRoute.value.path).toBe('/')
    expect($('.home h1')).toBeTruthy()
  })

  it('a malformed filter link is ignored and the items still show', async () => {
    const bad = btoa(JSON.stringify([['category', 'any', 'Hats']])).replace(/=+$/, '')
    await open(`/lunar/hat?f=${bad}`)
    expect(cards().length).toBe(2)
    expect($('.chips')).toBeNull()
  })

  it('a text op on a list field shows and can be edited without breaking the page', async () => {
    const odd = btoa(JSON.stringify([['category', 'contains', 'Hats']])).replace(/=+$/, '')
    await open(`/lunar/hat?f=${odd}`)
    expect(cards().length).toBe(2)
    expect($('.chips .chip')!.textContent).toContain('Hats')
    press($('.chips .chip .lbl'))
    await settle(10)
    expect($('.side')).toBeTruthy()
  })

  it("a shared link's sort applies without replacing the remembered one", async () => {
    const key = 'assetviewer.sort.lunar.cloak'
    const mine = JSON.stringify([{ field: 'name', dir: 'desc' }])
    localStorage.setItem(key, mine)
    await open('/lunar/cloak?s=name:asc')
    expect($('.sortchip')!.textContent).toContain('Name ↑')
    await settle(5)
    expect(localStorage.getItem(key)).toBe(mine)
  })

  it('a corrupt remembered sort is dropped', async () => {
    localStorage.setItem('assetviewer.sort.lunar.cloak', JSON.stringify([null, { field: 'name', dir: 'sideways' }, 3]))
    await open('/lunar/cloak')
    expect($('.sortchip')).toBeNull()
    expect(cards().length).toBeGreaterThan(0)
  })

  it('a collection counts only the items that exist', async () => {
    const c = useCollections('lunar')
    const known = $$('.card').length // nothing mounted yet
    expect(known).toBe(0)
    const { router } = await open('/lunar/hat')
    const real = cards()[0]!
    const id = useLunarId(real)
    c.set('fav', id, true)
    c.set('fav', 'no-such-item', true)
    await router.push('/lunar/col-fav')
    await settle(20)
    expect(menu()).toContain('Favorites (1)')
    expect(count()).toBe('1 item')
    // the unknown id is kept, in case it comes back
    expect(c.get('fav')!.items).toContain('no-such-item')
  })
})

describe('category grid', () => {
  it('shows the category items with a count and a page title', async () => {
    await open('/lunar/cloak')
    expect(count()).toBe('3 items')
    expect(cards()).toEqual(['12', 'Blue Cloak', 'Unl'])
    expect(document.title).toBe('Lunar Client cloaks · Asset Viewer')
    expect(menuItem('Cloaks').classList.contains('on')).toBe(true)
  })

  it('search hides items and is mirrored to ?q=', async () => {
    const { router } = await open('/lunar/cloak')
    const input = $<HTMLInputElement>('input.search')!
    input.value = 'blue'
    input.dispatchEvent(new Event('input'))
    await settle(60)
    expect(cards()).toEqual(['Blue Cloak'])
    expect(count()).toBe('1 item')
    // the address follows once the typing pauses
    expect(router.currentRoute.value.query.q).toBeUndefined()
    await settle(300)
    expect(router.currentRoute.value.query.q).toBe('blue')
  })

  it('a linked filter grays failing items and moves passing ones first; a linked sort orders them', async () => {
    const f = btoa(JSON.stringify([['animated', 'is', true]])).replace(/=+$/, '')
    await open(`/lunar/cloak?f=${f}&s=name:desc`)
    expect(cards()).toEqual(['Unl', 'Blue Cloak', '12'])
    expect($$('.card').map((c) => c.classList.contains('gray'))).toEqual([false, false, true])
    expect($('.chip .lbl')!.textContent).toContain('Animated: yes')
  })

  it('the sort is remembered per category', async () => {
    localStorage.setItem('assetviewer.sort.lunar.cloak', JSON.stringify([{ field: 'name', dir: 'desc' }]))
    await open('/lunar/cloak')
    expect(cards()).toEqual(['Unl', 'Blue Cloak', '12'])
    expect($('.sortchip')!.textContent).toContain('Name ↓')
  })

  it('selecting cards: count, Clear, Compare (2-4) opens ?cmp=', async () => {
    const { router } = await open('/lunar/cloak')
    const ticks = () => $$('.card .pick input')
    expect($('.tray')).toBeNull()
    press(ticks()[0])
    await settle()
    expect($('.selcount')!.textContent).toBe('1 selected')
    expect(byText('Compare', 'button')!.hasAttribute('disabled')).toBe(true)
    expect($$('.card').map((c) => c.classList.contains('gray'))).toEqual([false, true, true])
    press(ticks()[2])
    await settle()
    expect(byText('Compare', 'button')!.hasAttribute('disabled')).toBe(false)
    expect($$('.tray .thumb')).toHaveLength(2)
    expect(byText('Export', '.tray button')).toBeTruthy()
    press(byText('Compare', 'button'))
    await settle(20)
    expect(router.currentRoute.value.query.cmp).toBe('12,unlisted:cosmetics/cloaks/unl.webp')
    await vi.waitFor(() => expect($('.compare h1')?.textContent).toBe('Compare 2 items'))
  })

  it('Select all / Deselect all; changing category clears the selection', async () => {
    const { router } = await open('/lunar/cloak')
    press(byText('Select all', 'button'))
    await settle()
    expect($('.selcount')!.textContent).toBe('3 selected')
    press(byText('Deselect all', 'button'))
    await settle()
    expect($('.selcount')).toBeNull()
    press(byText('Select all', 'button'))
    await settle()
    await router.push('/lunar/hat')
    await settle(20)
    expect($('.selcount')).toBeNull()
  })

  it('list view is remembered and hides the zoom controls', async () => {
    await open('/lunar/cloak')
    press(byText('View', '.toolbar button'))
    await settle(10)
    expect($('.zoom')).toBeTruthy()
    press(byText('List view', 'button'))
    await settle()
    expect(localStorage.getItem('assetviewer.view')).toBe('list')
    expect($$('.list .row:not(.head)')).toHaveLength(3)
    expect($('.zoom')).toBeNull()
  })

  it('opening a card puts it in the address and the title, and shows the details', async () => {
    const { router } = await open('/lunar/cloaks?s=name:asc')
    press($$('.card')[1]!)
    await settle(30)
    expect(router.currentRoute.value.fullPath).toBe('/lunar/cloaks/blue-cloak?s=name:asc')
    expect(document.title).toBe('Blue Cloak, Lunar Client cloak · Asset Viewer')
    await vi.waitFor(() => expect($('.details .title')?.textContent).toBe('Blue Cloak'))
    expect($('.info')!.textContent).toContain('Cloaks')
  })

  it('a deep link opens the details directly', async () => {
    await open('/lunar/hats/crown')
    await vi.waitFor(() => expect($('.details .title')?.textContent).toBe('Crown'))
  })

  it('an older deep link leads to the address the item has now', async () => {
    const { router } = await open('/lunar/hat?item=1&q=cr')
    await vi.waitFor(() => expect($('.details .title')?.textContent).toBe('Crown'))
    expect(router.currentRoute.value.fullPath).toBe('/lunar/hats/crown?q=cr')
  })

  it('on a mixed page the open item is in the query, and its own page is the canonical one', async () => {
    const { router } = await open('/lunar/everything?item=1')
    await vi.waitFor(() => expect($('.details .title')?.textContent).toBe('Crown'))
    expect(router.currentRoute.value.fullPath).toBe('/lunar/everything?item=1')
    expect($<HTMLLinkElement>('link[rel=canonical]')!.href).toBe('https://assetviewer.prometheusreengineer.ing/lunar/hats/crown')
  })

  it('3D cards load their models through the shared renderer once visible', async () => {
    await open('/lunar/cloak')
    await settle(50)
    expect($$('.card .pi-exclamation-triangle')).toHaveLength(0)
    expect(FakeWebGLRenderer.instances.length).toBeGreaterThan(0)
  })
})

describe('All and collections', () => {
  it('All opens right away', async () => {
    const { router } = await open('/lunar/cloak')
    press(menuItem('All'))
    await settle(20)
    expect(router.currentRoute.value.path).toBe('/lunar/everything')
    expect(count()).toBe('16 items')
    expect(dialog.value).toBeFalsy()
  })

  it('a collection page shows its items; Favorites cannot be deleted', async () => {
    const c = useCollections('lunar')
    c.toggle('fav', '1')
    c.toggle('fav', '3')
    await open('/lunar/col-fav')
    expect($('.title .text')!.textContent).toBe('Favorites')
    expect(count()).toBe('2 items')
    expect(cards()).toEqual(['Crown', 'Blue Cloak'])
    expect(await manage('Delete')).toBe(false)
    expect(document.title).toBe('Favorites · Lunar Client · Asset Viewer')
    // union of the fields of both categories
    press(byText('Filter and sort', 'button'))
    await settle(10)
    expect($$('.by .what').map((e) => e.textContent)).toContain('Animated')
  })

  it("a card says what the page leaves open: nothing in a category, the category in All, and what is worn", async () => {
    useOutfit(lunarProvider).clear()
    const { router } = await open('/lunar/cloak')
    const subs = () => $$('.card .text').map((e) => [...e.querySelectorAll('.sub, .worn')].map((x) => x.textContent).join(''))
    expect(subs()).toEqual(['', '', ''])
    await useOutfit(lunarProvider).wear(lunarProvider.itemById!('3')!)
    await settle()
    expect(subs()).toEqual(['', 'Worn', ''])
    await router.push('/lunar/everything')
    await settle(20)
    const sub = (name: string) => $$('.card').find((e) => e.getAttribute('aria-label') === name)!
    expect(sub('Blue Cloak').querySelector('.sub')!.textContent).toBe('Cloaks')
    // beside the name
    expect(sub('Blue Cloak').querySelector('.head')!.textContent).toBe('Blue CloakWorn')
    expect($$('.side nav .pi')).toHaveLength(4) // only the folds
    useOutfit(lunarProvider).clear()
  })

  it('Only saved shows what is in a collection, and is part of the link', async () => {
    useCollections('lunar').toggle('fav', '3')
    const { router } = await open('/lunar/cloak')
    press(byText('Only saved', 'button'))
    await settle(300)
    expect(cards()).toEqual(['Blue Cloak'])
    expect(router.currentRoute.value.query.sv).toBe('1')
  })

  it('Wear all puts a collection on, one item for each slot', async () => {
    const c = useCollections('lunar')
    for (const id of ['1', '3']) c.toggle('fav', id)
    const { router } = await open('/lunar/col-fav')
    press(byText('Wear all', 'button'))
    await settle(50)
    expect(router.currentRoute.value.path).toBe('/lunar/outfit')
    expect(JSON.parse(localStorage.getItem('assetviewer.outfit')!)).toEqual({ o: 'hat:1,cloak:3' })
    expect($('.look small')!.textContent).toBe('2 worn')
    press(byText('Save look', 'button'))
    await settle()
    dialog.value!.resolve('My look')
    await settle(20)
    expect(c.all().find((x) => x.name === 'My look')!.items).toEqual(['1', '3'])
    useOutfit(lunarProvider).clear()
  })

  it('new collection from the sidebar; rename; delete goes back to Favorites', async () => {
    const { router } = await open('/lunar/hat')
    press(menuItem('New collection'))
    await settle()
    dialog.value!.resolve('Mine')
    await settle(20)
    const mine = useCollections('lunar').all().find((x) => x.name === 'Mine')!
    expect(router.currentRoute.value.path).toBe(`/lunar/col-${mine.id}`)
    await manage('Rename')
    expect(dialog.value!.input).toBe('Mine')
    dialog.value!.resolve('Ours')
    await settle()
    expect($('.title .text')!.textContent).toBe('Ours')
    await manage('Delete')
    expect(dialog.value!.danger).toBe(true)
    dialog.value!.resolve(true)
    await settle(20)
    expect(router.currentRoute.value.path).toBe('/lunar/col-fav')
    expect(useCollections('lunar').get(mine.id)).toBeUndefined()
  })

  it('export downloads the collection JSON; import merges a file and reports it', async () => {
    useCollections('lunar').toggle('fav', '1')
    let blob: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => ((blob = b as Blob), 'blob:x'))
    const clicked: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.download)
    })
    await open('/lunar/col-fav')
    await manage('Export as JSON')
    expect(clicked).toEqual(['favorites.json'])
    expect(JSON.parse(await blob!.text()).collections[0]).toEqual({ name: 'Favorites', items: [{ id: '1', name: 'Crown' }] })
    const input = $<HTMLInputElement>('.toolbar input[type=file]')!
    const file = new File([JSON.stringify({ collections: [{ name: 'Favorites', items: ['3', '1'] }] })], 'c.json', { type: 'application/json' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new Event('change'))
    await settle(20)
    expect(dialog.value!.title).toBe('Import finished')
    expect(dialog.value!.message).toBe('Imported 1 item.')
    dialog.value!.resolve(true)
    Object.defineProperty(input, 'files', { value: [new File(['nope'], 'bad.json')], configurable: true })
    input.dispatchEvent(new Event('change'))
    await settle(20)
    expect(dialog.value!.title).toBe('Import failed')
  })

  it('the outfit builder page', async () => {
    await open('/lunar/outfit')
    expect($$('.slot .cat').map((s) => s.textContent)).toContain('Hats')
    expect($('.toolbar')).toBeNull()
  })
})
