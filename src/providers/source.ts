// Building blocks for `CosmeticProvider.source()`.
import type { SourceGroup } from './types'

const baseName = (p: string) => p.split('/').pop()!
/** `a/bunny.gek.json` -> .gek.json */
const ending = (p: string) => /(\.[a-z]+)?\.[a-z0-9]+$/i.exec(baseName(p))?.[0].toLowerCase() ?? baseName(p)

/** What an index says of a file. */
export const fileGroup = (path: string, data: unknown, more: Partial<SourceGroup> = {}): SourceGroup => ({ title: baseName(path), kind: `${more.deep ? 'Referenced ' : ''}${ending(path)} file`, data, ...more })
/** What is written in a file of the item's own: known once that file is read. */
export const insideGroup = (path: string, data: unknown): SourceGroup => ({ title: `Inside ${baseName(path)}`, kind: `Inside ${ending(path)}`, data, deep: true })
