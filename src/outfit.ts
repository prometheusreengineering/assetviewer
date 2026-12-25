import { computed, ref, toRaw, type ComputedRef, type Ref } from 'vue'
import type { CategoryDef, CosmeticItem, CosmeticProvider } from './providers/types'

// What the player wears, per provider: shared by the outfit page, the details panel, the cards and the sidebar.

/** Category -> item id. */
export type Outfit = Record<string, string>

export const encodeOutfit = (o: Outfit) => Object.entries(o).map(([c, id]) => `${c}:${id}`).join(',')
export function parseOutfit(o: unknown): Outfit {
  if (typeof o !== 'string' || !o) return {}
  return Object.fromEntries(
    o
      .split(',')
      .filter((p) => p.includes(':'))
      .map((p) => [p.slice(0, p.indexOf(':')), p.slice(p.indexOf(':') + 1)])
      .filter(([c, id]) => c && id),
  )
}

/** The provider's pose category (null: it can't pose an outfit). */
export const poseCategory = (p: CosmeticProvider) => (p.emoteCategory === undefined ? 'emotes' : p.emoteCategory)
/** The poses an outfit can take. */
export const posesOf = (p: CosmeticProvider): CosmeticItem[] => p.poses?.() ?? (poseCategory(p) ? p.items(poseCategory(p)!) : [])
/** Every wearable 3D category is a slot. */
export const outfitSlots = (p: CosmeticProvider): CategoryDef[] => p.categories().filter((c) => c.group?.startsWith('Cosmetics') && c.id !== poseCategory(p))

export interface OutfitState {
  outfit: Ref<Outfit>
  emoteId: Ref<string | null>
  /** What the last change took off or left out, and why. */
  note: Ref<string>
  worn: ComputedRef<CosmeticItem[]>
  wornIds: ComputedRef<Set<string>>
  canWear(item: CosmeticItem): boolean
  /** Puts an item in its category's slot; anything it can't be worn with comes off. */
  wear(item: CosmeticItem): Promise<void>
  takeOff(category: string): void
  toggle(item: CosmeticItem): Promise<void>
  /** Puts on the first item of each category; `keep` wins conflicts. */
  setAll(outfit: Outfit, keep?: string[]): Promise<void>
  setEmote(id: string | null): void
  clear(): void
  /** Shows someone's link without replacing the saved outfit (until something is changed). */
  show(outfit: Outfit, emoteId: string | null): void
  /** Back to the saved outfit. */
  reload(): void
}

// Lunar keeps the original key so saved outfits survive.
const keyOf = (provider: string) => (provider === 'lunar' ? 'assetviewer.outfit' : `assetviewer.outfit.${provider}`)

function create(provider: CosmeticProvider): OutfitState {
  const KEY = keyOf(provider.id)
  const outfit = ref<Outfit>({})
  const emoteId = ref<string | null>(null)
  const note = ref('')
  let turn = 0

  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ o: encodeOutfit(outfit.value) || undefined, e: emoteId.value || undefined }))
    } catch {}
  }
  const nameOf = (id: string) => provider.itemById?.(id)?.name ?? id

  /** Drops what conflicts with the slots in `first` (kept), then any later conflicts in slot order. */
  async function withoutConflicts(o: Outfit, first: string[]): Promise<{ outfit: Outfit; removed: string[] }> {
    if (!provider.exclusions) return { outfit: o, removed: [] }
    const order = [...first, ...Object.keys(o).filter((c) => !first.includes(c))]
    const kept: Outfit = {}
    const excl = new Map<string, string[]>()
    const removed: string[] = []
    for (const cat of order) {
      const id = o[cat]
      const item = id ? provider.itemById?.(id) : undefined
      if (!id || !item) continue
      excl.set(cat, await provider.exclusions(item))
      const clash = Object.keys(kept).find((k) => excl.get(k)!.includes(cat) || excl.get(cat)!.includes(k))
      if (clash) removed.push(`${nameOf(id)} (can't be worn with ${nameOf(kept[clash]!)})`)
      else kept[cat] = id
    }
    return { outfit: kept, removed }
  }
  async function change(o: Outfit, first: string[], verb: string) {
    const mine = ++turn
    const r = await withoutConflicts(o, first)
    if (mine !== turn) return
    note.value = r.removed.length ? `${verb} ${r.removed.join(', ')}` : ''
    outfit.value = r.outfit
    save()
  }

  const worn = computed(() => Object.values(outfit.value).map((id) => provider.itemById?.(id)).filter((x): x is CosmeticItem => !!x))
  const state: OutfitState = {
    outfit,
    emoteId,
    note,
    worn,
    wornIds: computed(() => new Set(worn.value.map((it) => it.id))),
    canWear: (item) => !!provider.dressPlayer && item.render === '3d' && outfitSlots(provider).some((c) => c.id === item.category),
    wear: (item) => change({ ...outfit.value, [item.category]: item.id }, [item.category], 'Took off'),
    takeOff(category) {
      turn++
      const { [category]: _, ...rest } = outfit.value
      outfit.value = rest
      note.value = ''
      save()
    },
    async toggle(item) {
      if (outfit.value[item.category] === item.id) state.takeOff(item.category)
      else await state.wear(item)
    },
    setAll: (o, keep = []) => change(o, keep, 'Left out'),
    setEmote(id) {
      emoteId.value = id
      save()
    },
    clear() {
      turn++
      outfit.value = {}
      note.value = ''
      save()
    },
    show(o, e) {
      turn++
      outfit.value = o
      emoteId.value = e
      note.value = ''
    },
    reload() {
      let saved: { o?: unknown; e?: unknown } | null = null
      try {
        saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      } catch {}
      state.show(parseOutfit(saved?.o), typeof saved?.e === 'string' ? saved.e : null)
    },
  }
  state.reload()
  return state
}

// Keyed by the provider object: a placeholder is replaced by the real one once its code is loaded.
const states = new WeakMap<CosmeticProvider, OutfitState>()
export function useOutfit(from: CosmeticProvider): OutfitState {
  const provider = toRaw(from)
  let s = states.get(provider)
  if (!s) states.set(provider, (s = create(provider)))
  return s
}
