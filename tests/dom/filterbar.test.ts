import { describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import FilterBar from '../../src/components/FilterBar.vue'
import type { Rule, SortKey } from '../../src/filtering'
import type { FieldDef } from '../../src/providers/types'
import { $, $$, byText, mountApp, press, settle } from '../helpers/mount'

const FIELDS: FieldDef[] = [
  { key: 'name', label: 'Name', type: 'text' },
  { key: 'size', label: 'Size', type: 'number' },
  { key: 'released', label: 'Released', type: 'date' },
  { key: 'themes', label: 'Theme', type: 'multi', options: ['A', 'B'] },
  { key: 'animated', label: 'Animated', type: 'bool' },
]

/** FilterBar with its three v-models in a host component. */
async function mountBar(init: { fields?: FieldDef[]; onLook?: (f?: string) => void; rules?: Rule[]; sorts?: SortKey[]; search?: string; measuring?: { done: number; total: number } } = {}) {
  const search = ref(init.search ?? '')
  const rules = ref<Rule[]>(init.rules ?? [])
  const sorts = ref<SortKey[]>(init.sorts ?? [])
  const Host = defineComponent({
    setup: () => () =>
      h(
        FilterBar,
        {
          fields: init.fields ?? FIELDS,
          onLook: init.onLook,
          measuring: init.measuring,
          search: search.value,
          'onUpdate:search': (v: string) => (search.value = v),
          rules: rules.value,
          'onUpdate:rules': (v: Rule[]) => (rules.value = v),
          sorts: sorts.value,
          'onUpdate:sorts': (v: SortKey[]) => (sorts.value = v),
        },
        { default: () => h('span', { class: 'slotted' }, 'extra') },
      ),
  })
  const { wrapper } = await mountApp(Host)
  return { wrapper, search, rules, sorts }
}
const chips = () => $$('.chip:not(.sortchip) .lbl').map((e) => e.textContent!.trim())

describe('FilterBar', () => {
  it('search box drives the search model; the slot renders in the bar', async () => {
    const { wrapper, search } = await mountBar()
    await wrapper.find('input.search').setValue('crown')
    expect(search.value).toBe('crown')
    expect(wrapper.find('.bar .slotted').exists()).toBe(true)
    expect(wrapper.find('.chips').exists()).toBe(false)
    wrapper.unmount()
  })

  it('describes rules of every type as chips', async () => {
    const day = Date.UTC(2024, 0, 2)
    const { wrapper } = await mountBar({
      rules: [
        { id: 1, field: 'name', op: 'contains', value: 'gold' },
        { id: 2, field: 'size', op: 'between', value: 1000, value2: 2000 },
        { id: 3, field: 'released', op: 'gt', value: day },
        { id: 4, field: 'themes', op: 'none', value: ['A', 'B'] },
        { id: 5, field: 'animated', op: 'is', value: false },
        { id: 6, field: 'size', op: 'eq', value: null },
        { id: 7, field: 'themes', op: 'any', value: [] },
        { id: 8, field: 'gone', op: 'eq', value: 1 },
      ],
    })
    expect(chips()).toEqual([
      'Name contains gold',
      `Size between ${(1000).toLocaleString()} – ${(2000).toLocaleString()}`,
      'Released after 2024-01-02',
      'Theme none of A, B',
      'Animated: no',
      'Size = …',
      'Theme any of …',
      'gone',
    ])
    wrapper.unmount()
  })

  const openPanel = async () => {
    press(byText('Filter and sort', 'button'))
    await settle()
  }
  const pick = async (label: string) => {
    press($$('.by .line').find((e) => e.textContent!.startsWith(label)))
    await settle()
  }
  const type = async (el: HTMLInputElement, value: string) => {
    el.value = value
    el.dispatchEvent(new Event('input'))
    await nextTick()
  }
  const inputs = () => $$<HTMLInputElement>('.edit input')

  it('filters while typing, in the same input; emptying it drops the rule', async () => {
    const { wrapper, rules } = await mountBar()
    await openPanel()
    const input = inputs()[0]!
    await type(input, 'hat')
    expect(rules.value).toEqual([{ id: 1, field: 'name', op: 'contains', value: 'hat' }])
    expect(chips()).toEqual(['Name contains hat'])
    expect(inputs()[0]).toBe(input)
    press(byText('starts with', '.edit button'))
    await settle()
    expect(rules.value).toEqual([{ id: 1, field: 'name', op: 'starts', value: 'hat' }])
    await type(input, '')
    expect(rules.value).toEqual([])
    expect(inputs()[0]).toBe(input)
    wrapper.unmount()
  })

  it('list, yes/no, number and date fields', async () => {
    const { wrapper, rules } = await mountBar()
    const values = () => rules.value.map((r) => [r.field, r.op, r.value, r.value2])
    await openPanel()
    await pick('Theme')
    press(byText('B', '.opt'))
    await settle()
    press(byText('A', '.opt'))
    await settle()
    expect(values()).toEqual([['themes', 'any', ['B', 'A'], undefined]])
    press(byText('B', '.opt'))
    await settle()
    press(byText('A', '.opt'))
    await settle()
    expect(rules.value).toEqual([])
    await pick('Animated')
    press(byText('No', '.edit .seg button'))
    await settle()
    expect(values()).toEqual([['animated', 'is', false, undefined]])
    press(byText('Either', '.edit .seg button'))
    await settle()
    expect(rules.value).toEqual([])
    await pick('Size')
    press(byText('between', '.edit button'))
    await settle()
    await type(inputs()[0]!, '10')
    await type(inputs()[1]!, '20')
    expect(values()).toEqual([['size', 'between', 10, 20]])
    // the other end goes with the condition that needed it
    press(byText('≥', '.edit button'))
    await settle()
    expect(values()).toEqual([['size', 'ge', 10, undefined]])
    await pick('Released')
    await type(inputs()[0]!, '2024-01-02')
    expect(rules.value.at(-1)).toMatchObject({ field: 'released', op: 'gt', value: Date.UTC(2024, 0, 2) })
    expect(chips().at(-1)).toBe('Released after 2024-01-02')
    wrapper.unmount()
  })

  it('a chip opens its field; ids continue after linked rules; a field can have several conditions', async () => {
    const { wrapper, rules } = await mountBar({ rules: [{ id: 7, field: 'size', op: 'gt', value: 5 }] })
    press($('.chip .lbl'))
    await settle()
    expect($('.edit h2')!.textContent).toBe('Size')
    await type(inputs()[0]!, '6')
    expect(rules.value).toEqual([{ id: 7, field: 'size', op: 'gt', value: 6 }])
    press(byText('Another condition', 'button'))
    await settle()
    await type(inputs()[1]!, '9')
    expect(rules.value.map((r) => r.id)).toEqual([7, 8])
    expect($('.by .mark')!.textContent).toBe('2')
    press($('.edit .drop'))
    await settle()
    expect(rules.value.map((r) => r.id)).toEqual([8])
    wrapper.unmount()
  })

  it('a linked text op on a list field shows and becomes a list', async () => {
    const { wrapper, rules } = await mountBar({ rules: [{ id: 1, field: 'themes', op: 'contains', value: 'A' }] })
    press($('.chip .lbl'))
    await settle()
    press(byText('B', '.opt'))
    await settle()
    expect(rules.value).toEqual([{ id: 1, field: 'themes', op: 'any', value: ['A', 'B'] }])
    wrapper.unmount()
  })

  it('removing a chip drops its rule without opening the panel; Clear all resets everything', async () => {
    const { wrapper, rules, sorts, search } = await mountBar({
      search: 'x',
      rules: [
        { id: 1, field: 'name', op: 'contains', value: 'a' },
        { id: 2, field: 'animated', op: 'is', value: true },
      ],
      sorts: [{ field: 'size', dir: 'desc' }],
    })
    press($('.chip .x'))
    await settle()
    expect(rules.value.map((r) => r.id)).toEqual([2])
    expect($('.filters')).toBeNull()
    press(byText('Clear all', 'button'))
    await settle()
    expect(rules.value).toEqual([])
    expect(sorts.value).toEqual([])
    expect(search.value).toBe('')
    wrapper.unmount()
  })

  it('sort: a press adds a level, the next one turns it around, and each can be removed', async () => {
    const { wrapper, sorts } = await mountBar()
    await openPanel()
    const line = (label: string) => $$('.sort').find((e) => e.textContent!.includes(label))!
    press(line('Name').querySelector('.turn'))
    await settle()
    // numbers start with the highest
    press(line('Size').querySelector('.turn'))
    await settle()
    expect(sorts.value).toEqual([
      { field: 'name', dir: 'asc' },
      { field: 'size', dir: 'desc' },
    ])
    expect($('.sortchip')!.textContent).toContain('Name ↑, Size ↓')
    expect(line('Size').textContent).toBe('2SizeHigh to low')
    press(line('Name').querySelector('.turn'))
    await settle()
    expect(sorts.value[0]!.dir).toBe('desc')
    press(line('Name').querySelector('.drop'))
    await settle()
    expect(sorts.value).toEqual([{ field: 'size', dir: 'desc' }])
    wrapper.unmount()
  })

  it('Escape closes the panel', async () => {
    const { wrapper } = await mountBar()
    await openPanel()
    $('.filters')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await settle()
    expect($('.filters')).toBeNull()
    wrapper.unmount()
  })

  it('many fields: headings, a search, and what is in use at the top', async () => {
    const looks: (string | undefined)[] = []
    const more: FieldDef[] = Array.from({ length: 12 }, (_, i) => ({ key: `l|Catalog|D${i}`, label: `Detail ${i}`, type: 'text', group: 'Catalog' }))
    const { wrapper } = await mountBar({ fields: [...FIELDS, ...more], rules: [{ id: 1, field: 'l|Catalog|D7', op: 'contains', value: 'x' }], onLook: (f) => looks.push(f) })
    await openPanel()
    const names = () => $$('.by .what').map((e) => e.textContent)
    expect($$('.by h3').map((e) => e.textContent)).toEqual(['Catalog'])
    expect(names().indexOf('Detail 7')).toBeLessThan(names().indexOf('Detail 0'))
    await wrapper.find('.by .seek').setValue('catalog 11')
    expect(names()).toEqual(['Detail 11'])
    press($('.by .line'))
    await settle()
    expect(looks.at(-1)).toBe('l|Catalog|D11')
    await wrapper.find('.by .seek').setValue('nope')
    expect($('.by .list')!.textContent).toContain('Nothing matches')
    press(byText('Filter and sort', 'button'))
    await settle()
    expect(looks.at(-1)).toBeUndefined()
    wrapper.unmount()
  })

  it('shows image measuring progress until done', async () => {
    const a = await mountBar({ rules: [{ id: 1, field: 'size', op: 'gt', value: 1 }], measuring: { done: 3, total: 10 } })
    expect(a.wrapper.find('.meas').text()).toContain('measuring images 3/10')
    a.wrapper.unmount()
    const b = await mountBar({ rules: [{ id: 1, field: 'size', op: 'gt', value: 1 }], measuring: { done: 10, total: 10 } })
    expect(b.wrapper.find('.meas').exists()).toBe(false)
    b.wrapper.unmount()
  })
})
