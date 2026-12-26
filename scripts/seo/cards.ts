// The pictures links are shown with (1200x630), drawn in a headless browser with the viewer's own models and code.
// scripts/seo.mjs opens this page and calls what is put on `window.seo`. Raise VERSION there when their look changes.
import '@fontsource-variable/space-grotesk'
import { AmbientLight, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { loadProvider } from '../../src/providers'
import { describe, PROVIDERS } from '../../src/providers/meta'
import { sectionsOf } from '../../src/sections'
import { itemSlugs } from '../../src/slugs'
import { itemPath } from '../../src/share'
import type { CosmeticItem, CosmeticProvider, LoadedModel } from '../../src/providers/types'

const W = 1200
const H = 630
const FROST = '#c8d8e8'
const WHITE = '#f8f8f8'
const SOFT = '#b4bfca'
const FONT = "'Space Grotesk Variable'"

// ---- models -------------------------------------------------------------------
const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
const scene = new Scene()
scene.add(new AmbientLight(0xffffff, 2.2))
const key = new DirectionalLight(0xffffff, 1.4)
key.position.set(-2, 3, -4)
scene.add(key)

interface Shot {
  picture: OffscreenCanvas
  /** Share of its square the model covers, and how light it is (0-1): what makes a picture worth showing. */
  cover: number
  light: number
}
const PROBE = 200
const PAD = 0.02

/** The model alone, as large as fits `w` x `h`; undefined when nothing of it can be seen. */
function shoot(model: LoadedModel, w: number, h: number): Shot | undefined {
  model.object.rotation.y += 0.45
  scene.add(model.object)
  try {
    if (model.timeline) {
      model.timeline.seek(model.timeline.duration * 0.45)
      model.timeline.paused = true
    }
    // Particles and effects need a moment to be there.
    const steps = model.still ? 1 : 16
    for (let i = 0; i < steps; i++) model.tick(1000 + i * 60)
    const camera = new PerspectiveCamera(30, 1, 1, 12)
    camera.position.set(0, 0.5, -4.2)
    camera.lookAt(0, 0, 0)
    // Wider than the view: what moves can leave it.
    camera.setViewOffset(1, 1, -0.3, -0.3, 1.6, 1.6)
    renderer.setSize(PROBE, PROBE, false)
    renderer.render(scene, camera)
    const small = new OffscreenCanvas(PROBE, PROBE).getContext('2d', { willReadFrequently: true })!
    small.drawImage(renderer.domElement, 0, 0)
    const d = small.getImageData(0, 0, PROBE, PROBE).data
    let [x0, y0, x1, y1, n, light] = [PROBE, PROBE, 0, 0, 0, 0]
    for (let y = 0; y < PROBE; y++)
      for (let x = 0; x < PROBE; x++) {
        const i = (y * PROBE + x) * 4
        if (d[i + 3]! < 12) continue
        n++
        light += (d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11) / 255
        x0 = Math.min(x0, x)
        y0 = Math.min(y0, y)
        x1 = Math.max(x1, x + 1)
        y1 = Math.max(y1, y + 1)
      }
    if (n < 12) return undefined
    ;[x0, y0, x1, y1] = [x0, y0, x1, y1].map((v, i) => (v / PROBE) * 1.6 - 0.3 + (i < 2 ? -PAD : PAD)) as [number, number, number, number]
    // Again, only that part and at the size it is shown.
    const scale = Math.min(w / (x1 - x0), h / (y1 - y0))
    const [pw, ph] = [Math.round((x1 - x0) * scale), Math.round((y1 - y0) * scale)]
    camera.setViewOffset(scale, scale, x0 * scale, y0 * scale, pw, ph)
    renderer.setSize(pw, ph, false)
    renderer.render(scene, camera)
    const picture = new OffscreenCanvas(pw, ph)
    picture.getContext('2d')!.drawImage(renderer.domElement, 0, 0)
    return { picture, cover: (n / PROBE ** 2) * 1.6 ** 2, light: light / n }
  } finally {
    scene.remove(model.object)
  }
}

const providers = new Map<string, CosmeticProvider>()
async function catalogOf(id: string) {
  let p = providers.get(id)
  if (!p) {
    p = await loadProvider(id)
    await p.load()
    providers.set(id, p)
  }
  return p
}
async function shootItem(p: CosmeticProvider, item: CosmeticItem, w: number, h: number) {
  const model = await p.loadModel(item)
  try {
    return shoot(model, w, h)
  } finally {
    model.dispose()
  }
}

// ---- cards --------------------------------------------------------------------
type Ctx = OffscreenCanvasRenderingContext2D
let mark: ImageBitmap

function sheet(): Ctx {
  const g = new OffscreenCanvas(W, H).getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  g.imageSmoothingQuality = 'high'
  return g
}
function text(g: Ctx, s: string, x: number, y: number, size: number, color: string, big = false) {
  g.font = `500 ${size}px ${FONT}`
  g.letterSpacing = big ? `${-0.045 * size}px` : '0px'
  g.fillStyle = color
  g.fillText(s, x, y)
}
function brand(g: Ctx) {
  g.drawImage(mark, 64, 46, 52, 52)
  text(g, 'Asset Viewer', 132, 82, 30, WHITE)
}

/** The lines `s` takes at `size`, or undefined when a word of it is too long. */
function wrap(g: Ctx, s: string, size: number, width: number) {
  g.font = `500 ${size}px ${FONT}`
  g.letterSpacing = `${-0.045 * size}px`
  const lines: string[] = []
  for (const word of s.split(/\s+/)) {
    const more = lines.length ? `${lines.at(-1)} ${word}` : word
    if (lines.length && g.measureText(more).width <= width) lines[lines.length - 1] = more
    else if (g.measureText(word).width <= width) lines.push(word)
    else return undefined
  }
  return lines
}
/** The name, as large as it fits, over a smaller line. X lays the title over the bottom 80 px or so. */
function words(g: Ctx, name: string, sub: string, width: number, sizes = [128, 112, 96, 84, 72, 60, 50, 42], frost?: string) {
  let size = 0
  let lines: string[] | undefined
  for (size of sizes) {
    lines = wrap(g, name, size, width)
    if (lines && lines.length * size <= 330) break
    lines = undefined
  }
  // The last words of the name can stand out.
  let plain = lines?.join(' ').split(' ').length ?? 0
  if (frost) plain -= frost.split(' ').length
  if (!lines) {
    size = 42
    lines = [name.length > 40 ? `${name.slice(0, 39)}…` : name]
  }
  text(g, sub, 64, 524, 34, SOFT)
  lines.forEach((line, i) => {
    const y = 466 - (lines!.length - 1 - i) * size * 0.98
    let x = 64
    for (const word of line.split(' ')) {
      text(g, `${word} `, x, y, size, plain-- > 0 || !frost ? WHITE : FROST, true)
      x += g.measureText(`${word} `).width
    }
  })
}
/** In the middle of a box; what is dark gets some light behind it, or it would be lost on black. */
function place(g: Ctx, shot: Shot, x: number, y: number, w: number, h: number) {
  const { picture: p } = shot
  if (shot.light < 0.22) {
    const [cx, cy, r] = [x + w / 2, y + h / 2, Math.max(p.width, p.height) * 0.62]
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, r)
    glow.addColorStop(0, '#46525f')
    glow.addColorStop(0.55, '#1c222a')
    glow.addColorStop(1, '#00000000')
    g.fillStyle = glow
    g.fillRect(cx - r, cy - r, r * 2, r * 2)
  }
  g.drawImage(p, x + (w - p.width) / 2, y + (h - p.height) / 2)
}
async function encoded(g: Ctx, type = 'image/jpeg'): Promise<string> {
  const blob = await g.canvas.convertToBlob({ type, quality: 0.8 })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

// ---- what the build script calls ------------------------------------------------
const seo = {
  /** The pages of a client, and the items that have one of their own (3D ones). */
  async catalog(id: string) {
    const p = await catalogOf(id)
    const pages = []
    for (const s of sectionsOf(p))
      for (const e of s.list) {
        const items = e.render !== '3d' || e.category === 'everything' ? [] : p.items(e.category).filter((it) => it.render === '3d')
        // The pages of All providers show other clients' items, whose own pages are elsewhere.
        const slugs = id === 'all' ? undefined : itemSlugs(items)
        pages.push({
          id: e.id,
          slug: e.slug,
          label: e.title,
          count: e.count,
          flat: e.render === '3d' ? undefined : e.render,
          items: items.map((it) => ({ id: it.id, slug: slugs?.get(it.id) ?? '', path: itemPath(p, it)!, name: it.name, facts: slugs ? (p.info?.(it) ?? {}) : {} })),
        })
      }
    return { name: p.name, pages }
  },
  async item(provider: string, id: string, sub: string) {
    const p = await catalogOf(provider)
    const item = p.itemById!(id)!
    const g = sheet()
    let error: string | undefined
    const shot = await shootItem(p, item, 660, 570).catch((e) => void (error = String(e)))
    if (shot) place(g, shot, 510, 30, 660, 570)
    brand(g)
    words(g, item.name, sub, shot ? 450 : 1000)
    return { jpeg: await encoded(g), blank: !shot, error }
  },
  /** The best six of the given items. */
  async category(provider: string, ids: string[], label: string, client: string) {
    const p = await catalogOf(provider)
    const [w, h] = ids.length === 1 ? [660, 570] : ids.length === 2 ? [325, 400] : [215, 255]
    // One that is slow to load isn't worth the wait: there are more than needed.
    const slow = () => new Promise<undefined>((r) => setTimeout(r, 30_000))
    const shots = (await Promise.all(ids.map((id) => Promise.race([shootItem(p, p.itemById!(id)!, w, h).catch(() => undefined), slow()])))).filter((s): s is Shot => !!s)
    const worth = (s: Shot) => Math.min(s.cover, 0.45) * Math.min(0.75, s.light + 0.1)
    const best = shots.sort((a, b) => worth(b) - worth(a)).slice(0, shots.length < 6 ? Math.min(3, shots.length) : 6)
    const g = sheet()
    best.forEach((s, i) => place(g, s, 505 + (i % 3) * (w + 10), best.length > 3 ? 45 + Math.floor(i / 3) * 280 : (H - h) / 2, w, h))
    brand(g)
    words(g, label, client, 420)
    return { jpeg: await encoded(g) }
  },
  /** A player wearing these, or the first of them that works out. */
  async client(provider: string, ids: string[]) {
    const p = await catalogOf(provider)
    const model = await p.dressPlayer!(ids.map((id) => p.itemById!(id)!))
    const shot = shoot(model, 660, 610)
    model.dispose()
    const g = sheet()
    if (shot) place(g, shot, 520, 10, 660, 610)
    brand(g)
    words(g, p.name, 'Cosmetics and emotes in 3D', 560, undefined, p.name.split(' ')[1])
    return { jpeg: await encoded(g), blank: !shot }
  },
  async plain(name: string, sub: string, frost?: string) {
    const g = sheet()
    brand(g)
    words(g, name, sub, 1000, [190, 160, 140, 120], frost)
    return { jpeg: await encoded(g) }
  },
  /** public/og.png: the one card that is part of the repository. */
  async home() {
    const g = sheet()
    g.drawImage(mark, W / 2 - 38, 52, 76, 76)
    g.font = `500 126px ${FONT}`
    g.letterSpacing = `${-0.045 * 126}px`
    const [a, b] = ['Find any ', 'cosmetic.']
    const [wa, wb] = [g.measureText(a).width, g.measureText(b).width]
    const x = (W - wa - wb) / 2
    text(g, a, x, 262, 126, WHITE, true)
    text(g, b, x + wa, 262, 126, FROST, true)
    const line = 'Six Minecraft clients in one 3D viewer'
    g.font = `500 34px ${FONT}`
    g.letterSpacing = '0px'
    text(g, line, (W - g.measureText(line).width) / 2, 330, 34, SOFT)
    // A chip per client, as on the home page.
    const names = Object.keys(PROVIDERS).filter((id) => id !== 'all').map((id) => describe(id).name)
    g.font = `500 30px ${FONT}`
    g.letterSpacing = '0px'
    const [pad, gap, high] = [28, 16, 66]
    ;[names.slice(0, 3), names.slice(3)].forEach((row, r) => {
      const widths = row.map((n) => g.measureText(n).width + pad * 2)
      let cx = (W - widths.reduce((s, w) => s + w, 0) - gap * (row.length - 1)) / 2
      const y = 386 + r * (high + gap)
      row.forEach((n, i) => {
        g.beginPath()
        g.roundRect(cx, y, widths[i]!, high, 18)
        g.fillStyle = '#0d0f13'
        g.fill()
        g.strokeStyle = '#343b46'
        g.lineWidth = 2
        g.stroke()
        text(g, n, cx + pad, y + 43, 30, '#dfe7ef')
        cx += widths[i]! + gap
      })
    })
    return encoded(g, 'image/png')
  },
}
declare global {
  interface Window {
    seo?: typeof seo
  }
}

mark = await createImageBitmap(await (await fetch('/icon.png')).blob())
await document.fonts.load(`500 40px ${FONT}`)
window.seo = seo
