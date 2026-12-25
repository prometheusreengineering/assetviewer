import type { Object3D } from 'three'
import type { LocalSetup } from './localFiles'

export interface CategoryDef {
  id: string
  label: string
  icon: string
  count: number
  /** Sidebar section heading. */
  group?: string
}

export type FieldValue = string | string[] | boolean | number

export interface CosmeticItem {
  id: string
  name: string
  category: string
  /** Provider-specific fields; filters read from these. */
  fields: Record<string, FieldValue>
  /** How the item renders: a 3D model, a flat image, or a non-visual file. */
  render: '3d' | 'image' | 'file'
  /** Card thumbnail for a 3D item: its image ('image'), or just the name ('none'); default is the live model. */
  thumb?: 'image' | 'none'
}

export type FieldType = 'text' | 'number' | 'date' | 'multi' | 'bool'

/** A field of the items that can be filtered and/or sorted. `name` is read from `item.name`, the rest from `item.fields`. */
export interface FieldDef {
  key: string
  label: string
  type: FieldType
  /** Known values for `multi` fields. */
  options?: string[]
  /** Measured lazily (see `ensureDimensions`); unknown until then. */
  lazy?: boolean
  /** Heading it is listed under in the filter panel. */
  group?: string
}

export interface DownloadFile {
  name: string
  data: Uint8Array
}

export interface LoadedModel {
  object: Object3D
  /** Raw source files, used for the zip download. */
  files: DownloadFile[]
  /** Texture frame count; >1 means an animated (vertically stacked) texture. */
  frames: number
  /** Advances texture frames and bone animation; call every frame with a time in ms. */
  tick: (ms: number) => void
  /** Animation states available for this model (e.g. idle, moving). */
  states: string[]
  state: string
  setState: (state: string) => void
  /** Playback control for timed animations (emotes); times in seconds. */
  timeline?: Timeline
  /** Colour variants (Essential); the first is the default. */
  variants?: string[]
  variant?: string
  setVariant?: (variant: string) => Promise<void>
  /** Emote sounds: off until the viewer turns them on (thumbnails never do). */
  hasSound?: boolean
  setSound?: (on: boolean) => void
  /** Sides a one-sided cosmetic can be worn on (Essential: left/right, front/back). */
  sides?: string[]
  side?: string
  setSide?: (side: string) => void
  /** `tick` changes nothing: no animation, texture frames or particles. */
  still?: boolean
  dispose: () => void
}

export interface Timeline {
  readonly duration: number
  readonly time: number
  paused: boolean
  seek(seconds: number): void
}

/** A file listed in the CDN index, for the raw file browser. */
export interface IndexedFile {
  /** Name shown on the cosmetic card for this file (or one derived from the path). */
  name: string
  path: string
  hash: string
  size: number
}

export interface RawFile {
  name: string
  url: string
  /** Decoded text if the file is text-like. */
  text?: string
  size: number
}

export type ArmorPiece = 'helmet' | 'chestplate' | 'leggings' | 'boots'
/** Essential's "cosmetics or armor" setting: both drawn, armor hides cosmetic parts, or cosmetics hide armor. */
export type ArmorMode = 'both' | 'armor' | 'cosmetics'
export interface DressOptions {
  armor?: ArmorPiece[]
  armorMode?: ArmorMode
}

/** A provider among all of them: how many items it brings, or why it doesn't. */
export interface ProviderSource {
  id: string
  name: string
  count: number
  state: 'ready' | 'connect' | 'failed'
}

/** Part of what a provider says about an item: an entry of its catalog, a line of its index, a file's contents. */
export interface SourceGroup {
  title: string
  data: unknown
  /** What groups like it are called for all items, where the title names a file. */
  kind?: string
  /** Only known by reading a file of the item's own. */
  deep?: boolean
}

export interface CosmeticProvider {
  id: string
  name: string
  available: boolean
  /** Where the assets are served from and who owns them (home page). */
  about?: { host: string; owner: string }
  /** The viewer supplies the data (their own files); while `needed()`, a setup panel replaces the page. */
  setup?: LocalSetup
  load(): Promise<void>
  categories(): CategoryDef[]
  fields(category: string): FieldDef[]
  items(category: string): CosmeticItem[]
  imageUrl(item: CosmeticItem): Promise<string>
  /** Frame layout (px) for stacked-frame images, if the item is animated. */
  imageFrames?(item: CosmeticItem): Promise<{ frameW?: number; frameH?: number; frametimeMs: number } | undefined>
  /** `raw` keeps player-space coordinates (unfitted) for dressing a player. */
  /** `slim` picks slim-arm (Alex) models where a cosmetic has them (worn by a slim-skinned player). */
  loadModel(item: CosmeticItem, opts?: { raw?: boolean; slim?: boolean }): Promise<LoadedModel>
  /** A player wearing `items`, optionally playing an emote item. */
  dressPlayer?(items: CosmeticItem[], emote?: CosmeticItem, opts?: DressOptions): Promise<LoadedModel>
  /** The category whose items are poses in the outfit builder (default `emotes`; null = no poses). */
  emoteCategory?: string | null
  /** The poses the outfit builder offers, if not all items of `emoteCategory`. */
  poses?(): CosmeticItem[]
  /** How an item is put on a player together with other providers' items (see Wearable in lunar/dress.ts). */
  wornAs?(item: CosmeticItem): { kind: string; morph?: unknown } | undefined
  /** The providers this one is made of. */
  sources?(): ProviderSource[]
  /** Outfit rules: the categories `item` can't be worn together with (Essential MUTUALLY_EXCLUSIVE). */
  exclusions?(item: CosmeticItem): Promise<string[]>
  /** The outfit builder offers armor (drawn stand-ins) and the provider's armor rules. */
  armor?: boolean
  /** The item's source files (model, textures, animations, metadata), for bulk export. */
  sourceFiles?(item: CosmeticItem): Promise<DownloadFile[]>
  /** Rough download size in bytes of sourceFiles(), from the index. */
  estimateSize?(item: CosmeticItem): number
  /** The provider an item really comes from, for one that is made of others. */
  origin?(item: CosmeticItem): { provider: CosmeticProvider; item: CosmeticItem }
  /** Looks up any item by id (deep links, collections). */
  itemById?(id: string): CosmeticItem | undefined
  /** Non-visual file items. */
  rawFile?(item: CosmeticItem): Promise<RawFile>
  /** Every file in the CDN index. */
  indexedFiles?(): IndexedFile[]
  /** The item to open in the modal for an indexed file (its owning cosmetic, or the file itself). */
  fileItem?(path: string): CosmeticItem
  /** Catalog statistics for the footer. */
  stats?(): { items: number; files: number; indexes: string[] }
  /** Measures the lazy fields (image width/height) of the items; resolves when done. */
  ensureDimensions?(items: CosmeticItem[], onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<void>
  /** What the viewer has to say about the item: names, measurements and what it worked out from the files. */
  info?(item: CosmeticItem): Record<string, string>
  /** Everything the provider itself says about the item, unabridged and as it came. */
  /** `files: false` leaves out what takes a download per item (the `deep` groups). */
  source?(item: CosmeticItem, opts?: { files?: boolean }): Promise<SourceGroup[]>
  /** Rows of `info()` that only repeat a row of `source()`: info label -> source label. */
  repeats?(item: CosmeticItem): Record<string, string>
}
