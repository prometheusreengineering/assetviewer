// Live: the real Laby Client indexes and a sample of models per category. Needs network access.
import { Mesh, MeshLambertMaterial } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { AnimationPlayer, type AnimFile } from '../../../src/three/animation/bedrockAnim'
import { buildGeoRig, type GeoFile } from '../../../src/three/geoModel'
import { buildLabyCatalog, COSMETICS_INDEX, cosmeticUrl, EMOTES_INDEX, emoteUrl, LABY_CATEGORIES, labyEmoteSequence, labyStates, textureUrl, type LabyEntry } from '../../../src/providers/laby/catalog'
import { pool, retry } from '../../helpers/live'

let entries: LabyEntry[]
const get = (url: string) =>
  retry(async () => {
    const res = await fetch(url)
    if (!res.ok && res.status !== 404) throw new Error(`${res.status} ${url}`)
    return res
  })
beforeAll(async () => {
  const [c, e] = await Promise.all([COSMETICS_INDEX, EMOTES_INDEX].map(async (u) => (await get(u)).json()))
  entries = buildLabyCatalog(c as never, e as never).entries
}, 60_000)

describe('live Laby Client catalog', () => {
  it('has hundreds of cosmetics and emotes, few without a category', () => {
    const cosmetics = entries.filter((e) => e.cosmetic)
    expect(cosmetics.length).toBeGreaterThan(500)
    expect(entries.length - cosmetics.length).toBeGreaterThan(300)
    expect(cosmetics.filter((e) => e.item.category === 'other').length).toBeLessThan(cosmetics.length / 10)
    expect(new Set(entries.map((e) => e.item.id)).size).toBe(entries.length)
  })
  it('a sample of every category builds and plays', async () => {
    const byCategory = LABY_CATEGORIES.map(([id]) => entries.filter((e) => e.cosmetic && e.item.category === id)).filter((l) => l.length)
    const sample = byCategory.flatMap((l) => [l[0]!, l[l.length >> 1]!, l.at(-1)!])
    const bad: string[] = []
    await pool([...new Set(sample)], 8, async (e) => {
      const c = e.cosmetic!
      const [geo, anim, tex] = await Promise.all([
        get(cosmeticUrl(c, 'geo.json')).then((r) => r.json() as Promise<GeoFile>),
        get(cosmeticUrl(c, 'animation.json')).then((r) => (r.ok ? (r.json() as Promise<AnimFile>) : { animations: {} })),
        get(e.options.texture ? textureUrl(e.options.texture) : cosmeticUrl(c, 'texture.png')),
      ])
      const { root, bones } = buildGeoRig(geo, new MeshLambertMaterial(), true)
      const s = labyStates(anim)
      const player = new AnimationPlayer(bones, s.file, new Map(), s.preferred)
      for (const state of player.states) {
        player.setState(state)
        player.tick(500)
      }
      let meshes = 0
      root.traverse((o) => void (o instanceof Mesh && meshes++))
      if (!meshes && !c.particles?.length) bad.push(`${c.name}: empty`)
      if (!tex.ok && !e.options.skin && !c.particles?.length) bad.push(`${c.name}: no texture`)
    })
    expect(bad).toEqual([])
  }, 120_000)
  it('most emotes of a sample have an animation for the player', async () => {
    const emotes = entries.filter((e) => e.emote && !e.item.fields.draft)
    const sample = emotes.filter((_, i) => i % Math.ceil(emotes.length / 60) === 0)
    let old = 0
    const bad: string[] = []
    await pool(sample, 8, async ({ emote: e }) => {
      const anim = (await (await get(emoteUrl(e!, 'animation.json'))).json()) as AnimFile
      if (!anim.animations) return void old++
      if (!labyEmoteSequence(anim).length) bad.push(`${e!.name}: nothing to play`)
      if (!e!.props) return
      const [geo, tex] = await Promise.all(['geo.json', 'texture.png'].map((f) => get(emoteUrl(e!, f))))
      if (!geo!.ok || !tex!.ok) bad.push(`${e!.name}: props missing`)
      else buildGeoRig((await geo!.json()) as GeoFile, new MeshLambertMaterial(), true)
    })
    expect(bad).toEqual([])
    expect(old).toBeLessThan(sample.length / 3)
  }, 120_000)
})
