import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { cut, iconsIn } from '../../scripts/iconSubset'

const css = readFileSync(new URL('../../node_modules/primeicons/primeicons.css', import.meta.url), 'utf8')

describe('the icons a build ships', () => {
  it('are the ones the code names, and all of those exist', () => {
    const used = iconsIn(fileURLToPath(new URL('../../src', import.meta.url)))
    const { rules, points, known } = cut(css, used)
    // Not icons: the classes that turn one, or make it as wide as the others.
    expect([...used].filter((n) => !known.has(n) && !['pi-spin', 'pi-fw', 'pi-pulse'].includes(n))).toEqual([])
    expect(points.length).toBeGreaterThan(30)
    expect(points.length).toBeLessThan(known.size / 2)
    expect(rules).toContain('.pi-bookmark:before')
    expect(rules).not.toContain('.pi-amazon:before')
    expect(rules).toContain('.pi-spin')
  })
})
