// Files the viewer picks from their own disk, and the copy they can ask the browser to keep of them.
import { createStore, type UseStore } from 'idb-keyval'
import type { Ref } from 'vue'

export interface LocalState {
  connected: boolean
  /** A folder picked with the browser's folder picker is remembered (it may need a click to open again). */
  storedHandle?: boolean
  remembered?: boolean
  error?: string
}

/** What components/LocalSetup.vue shows and calls for a provider that reads the viewer's own files. */
export interface LocalSetup {
  needed(): boolean
  disconnect(): Promise<void>
  state: Ref<LocalState>
  title: string
  lead: string
  hint: string
  folders: { id: string; label: string; path: string; optional?: boolean }[]
  connect(files: Record<string, File[]>, remember: boolean): Promise<void>
  /** Bytes a remembered copy takes, when that is worth knowing beforehand. */
  copySize?(files: Record<string, File[]>): Promise<number>
  /** The browser's folder picker (Chromium), for installs outside AppData. */
  pick?(): Promise<void>
  reconnect?(ask: boolean): Promise<boolean>
}

/** A database of the provider's own, opened on first use: not every environment has IndexedDB. */
export function lazyStore(name: string): () => UseStore {
  let store: UseStore | undefined
  return () => (store ??= createStore(name, 'kv'))
}

export interface StoredFile {
  path: string
  file: Blob
}
/** Picked files with their path inside the picked folder (stored files lose `webkitRelativePath`). */
export const pickedFiles = (files: Iterable<File>): StoredFile[] =>
  [...files].map((f) => ({ path: (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name, file: f }))
