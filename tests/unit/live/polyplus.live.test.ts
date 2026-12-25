// Live: the real PolyPlus catalog and every bundle in it (fetched directly: Node has no CORS). Needs network access.
import { beforeAll, describe, expect, it } from 'vitest'
import { POLYPLUS_CATALOG } from '../../../worker/polyplusProxy'
import { readBundle } from '../../../src/providers/polyplus'
import { buildPolyCatalog, type PolyEntry, type PolyFile } from '../../../src/providers/polyplus/catalog'
import { pool, retry } from '../../helpers/live'

let entries: PolyEntry[]
beforeAll(async () => {
  entries = buildPolyCatalog(await retry(async () => (await fetch(POLYPLUS_CATALOG)).json())).entries
}, 60_000)

describe('live PolyPlus catalog', () => {
  it('has the types this viewer knows, with covers and hashes', () => {
    expect(entries.length).toBeGreaterThan(80)
    expect([...new Set(entries.filter((e) => e.item.category === 'other').map((e) => e.type))]).toEqual([])
    for (const e of entries) for (const v of e.variants) expect(v.wide.url, e.item.name).toMatch(/^https:\/\/plus\.r2\.polyfrost\.org\/.+\?h=[0-9a-f]{64}$/)
  })
  it('every bundle holds files the viewer reads', async () => {
    const files = entries.flatMap((e) => e.variants.flatMap((v) => [v.wide, v.slim].filter((f): f is PolyFile => !!f).map((f) => ({ e, f }))))
    const bad: string[] = []
    await pool(files, 16, async ({ e, f }) => {
      const names = [...readBundle(f.url, await retry(async () => (await fetch(f.url)).arrayBuffer())).keys()]
      const has = (re: RegExp) => names.some((n) => re.test(n))
      if (!(e.type === 'emote' ? has(/\.json$/) : e.type === 'cape' ? has(/\.png$/) : has(/\.geo\.json$/) && has(/\.png$/))) bad.push(`${e.item.name}: ${names}`)
    })
    expect(bad).toEqual([])
  }, 120_000)
})
