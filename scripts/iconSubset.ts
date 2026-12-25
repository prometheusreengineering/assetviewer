// The icon font, cut down to the icons the code names (a tenth of it) and put into the stylesheet, so no page waits for
// a font of its own. Builds only: the dev server uses the whole font, and a new icon needs nothing but its name.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
// @ts-expect-error it has no types
import subsetFont from 'subset-font'
import type { Plugin } from 'vite'

/** Every `pi-...` in the sources, comments and all: one too many costs little. */
export function iconsIn(dir: string): Set<string> {
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(vue|ts|css)$/.test(f))
  return new Set(files.flatMap((f) => readFileSync(join(dir, f), 'utf8').match(/\bpi-[a-z0-9]+(-[a-z0-9]+)*/g) ?? []))
}

const ICON = /\.(pi-[a-z0-9-]+):before\s*\{\s*content:\s*"\\([0-9a-f]+)";?\s*\}\s*/g

/** The rules and code points of the stylesheet that stay. */
export function cut(css: string, used: Set<string>) {
  const points: number[] = []
  const known = new Set<string>()
  const rules = css.replace(ICON, (rule, name: string, point: string) => {
    known.add(name)
    if (!used.has(name)) return ''
    points.push(parseInt(point, 16))
    return rule
  })
  return { rules, points, known }
}

export function iconSubset(src: string): Plugin {
  return {
    name: 'icon-subset',
    apply: 'build',
    enforce: 'pre',
    async transform(css, id) {
      const file = id.split('?')[0]!
      if (!file.endsWith('primeicons/primeicons.css')) return
      const { rules, points } = cut(css, iconsIn(src))
      if (!points.length) throw new Error('primeicons.css has another form than expected')
      const font = await subsetFont(readFileSync(join(dirname(file), 'fonts/primeicons.ttf')), String.fromCodePoint(...points), { targetFormat: 'woff2' })
      const face = `@font-face { font-family: "primeicons"; font-display: block; src: url("data:font/woff2;base64,${font.toString('base64')}") format("woff2"); }`
      return { code: rules.replace(/@font-face\s*\{[^}]*\}/, face), map: null }
    },
  }
}
