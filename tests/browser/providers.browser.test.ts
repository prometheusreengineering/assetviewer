// PolyPlus and Laby Client from their live catalogs and Badlion Client from made-up jars, drawn with real WebGL.
import type { WebGLRenderer } from 'three'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { badlionProvider, connect } from '../../src/providers/badlion'
import { labyProvider } from '../../src/providers/laby'
import { polyplusProvider } from '../../src/providers/polyplus'
import type { CosmeticProvider } from '../../src/providers/types'
import { Viewer } from '../../src/three/viewer'
import { badlionJars, pickedFolder } from '../fixtures/badlion'

let viewer: Viewer
let errors: ReturnType<typeof vi.spyOn>
beforeAll(async () => {
  const host = document.createElement('div')
  Object.assign(host.style, { width: '200px', height: '200px' })
  document.body.append(host)
  viewer = new Viewer(host)
  viewer.autoRotate = false
  // The ResizeObserver sizes the canvas.
  await new Promise((r) => setTimeout(r, 100))
  errors = vi.spyOn(console, 'error')
})
afterEach(() => {
  expect(errors).not.toHaveBeenCalled()
  errors.mockClear()
})
afterAll(() => {
  viewer.dispose()
  document.body.innerHTML = ''
})

/** Share of the picture an item covers. */
async function drawn(p: CosmeticProvider, id: string): Promise<number> {
  const m = await p.loadModel(p.itemById!(id)!)
  viewer.setModel(m)
  m.tick(200)
  const { renderer, scene, camera } = viewer as unknown as { renderer: WebGLRenderer; scene: never; camera: never }
  renderer.render(scene, camera)
  const gl = renderer.getContext()
  const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight]
  const px = new Uint8Array(w * h * 4)
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px)
  let n = 0
  for (let i = 3; i < px.length; i += 4) if (px[i]! > 0) n++
  return n / (w * h)
}
const picture = (w: number, h: number): Uint8Array => {
  const c = document.createElement('canvas')
  Object.assign(c, { width: w, height: h })
  const g = c.getContext('2d')!
  g.fillStyle = '#3060ff'
  g.fillRect(0, 0, w, h)
  return Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]!), (x) => x.charCodeAt(0))
}

describe('providers in the browser', () => {
  it('Badlion Client: OBJ parts, MD5 models, cloaks and dragon sheets', async () => {
    await connect({ objects: pickedFolder('objects', badlionJars(picture)) }, false)
    for (const id of ['hat-1', 'wings-1', 'shield-1', 'cape-1', 'cape-2', 'wings-2', 'pet-1']) expect(await drawn(badlionProvider, id), id).toBeGreaterThan(0.01)
    await badlionProvider.setup!.disconnect()
  })
  it.each([
    ['PolyPlus', polyplusProvider],
    ['Laby Client', labyProvider],
  ])('%s: the first item of a few categories', async (_, p) => {
    await p.load()
    const cats = p.categories().filter((c) => c.group?.startsWith('Cosmetics')).slice(0, 4)
    expect(cats.length).toBeGreaterThan(2)
    for (const c of cats) {
      const first = p.items(c.id).find((i) => i.render === '3d')
      if (first) expect(await drawn(p, first.id), first.name).toBeGreaterThan(0.01)
    }
  })
})
