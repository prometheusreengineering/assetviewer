// Real WebGL in Chromium: the patched material compiles, models draw, and the shared grid renderer cuts its
// corners out and draws gray slots desaturated.
import { BoxGeometry, Mesh, MeshLambertMaterial, type WebGLRenderer } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fitObject } from '../../src/three/fit'
import { buildGeoRig, createMaterial, createTexture } from '../../src/three/geoModel'
import { SharedRenderer } from '../../src/three/sharedRenderer'
import { autoRotate } from '../../src/viewPrefs'
import { Viewer } from '../../src/three/viewer'
import { CROWN_GEO } from '../fixtures/lunar'
import type { GeoFile } from '../../src/three/geoModel'

/** A solid-colour bitmap. */
async function solid(color: string, w = 32, h = 32) {
  const c = new OffscreenCanvas(w, h)
  const g = c.getContext('2d')!
  g.fillStyle = color
  g.fillRect(0, 0, w, h)
  return createImageBitmap(c)
}
/** RGBA of the WebGL drawing buffer at CSS pixel (x, y from the top left); read right after drawing. */
function pixel(r: WebGLRenderer, x: number, y: number) {
  const gl = r.getContext()
  const pr = r.getPixelRatio()
  const out = new Uint8Array(4)
  gl.readPixels(Math.round(x * pr), gl.drawingBufferHeight - 1 - Math.round(y * pr), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out)
  return [...out]
}
const box = (el: HTMLElement, css: Partial<CSSStyleDeclaration>) => (Object.assign(el.style, css), el)
const cleanup: (() => void)[] = []
afterEach(() => {
  cleanup.splice(0).forEach((f) => f())
  document.body.innerHTML = ''
})

describe('material and geometry', () => {
  it('the patched Lambert shader compiles without errors and the rig draws', async () => {
    const errors = vi.spyOn(console, 'error')
    const host = box(document.createElement('div'), { width: '200px', height: '200px' })
    document.body.append(host)
    const viewer = new Viewer(host)
    cleanup.push(() => viewer.dispose())
    const mat = createMaterial(createTexture(await solid('#ff0000')))
    const { root } = buildGeoRig(CROWN_GEO as unknown as GeoFile, mat, true)
    root.scale.x *= -1
    const object = fitObject(root)
    viewer.autoRotate = false
    viewer.setModel({ object, files: [], frames: 1, tick: () => {}, states: [], state: '', setState: () => {}, dispose: () => {} })
    const r = (viewer as unknown as { renderer: WebGLRenderer }).renderer
    // let the ResizeObserver size the canvas, then draw a frame ourselves and read it back
    await new Promise((res) => setTimeout(res, 100))
    r.render((viewer as unknown as { scene: never }).scene, (viewer as unknown as { camera: never }).camera)
    const [red, g, b, a] = pixel(r, 100, 100)
    expect(a).toBe(255)
    expect(red).toBeGreaterThan(100)
    expect(g).toBeLessThan(80)
    expect(b).toBeLessThan(80)
    // corners stay transparent
    expect(pixel(r, 2, 2)[3]).toBe(0)
    expect(errors).not.toHaveBeenCalled()
  })

  it('alpha-tested cut-outs leave transparent texels see-through', async () => {
    const c = new OffscreenCanvas(32, 32)
    const g = c.getContext('2d')!
    g.fillStyle = '#00ff00'
    // opaque outer quarters, a cut-out middle (the fit spans the opaque texels, so both edges keep it full width)
    g.fillRect(0, 0, 8, 32)
    g.fillRect(24, 0, 8, 32)
    const mat = createMaterial(createTexture(await createImageBitmap(c)))
    const host = box(document.createElement('div'), { width: '200px', height: '200px' })
    document.body.append(host)
    const viewer = new Viewer(host)
    cleanup.push(() => viewer.dispose())
    viewer.autoRotate = false
    const plane: GeoFile = { 'minecraft:geometry': [{ description: { texture_width: 32, texture_height: 32 }, bones: [{ name: 'p', cubes: [{ origin: [-16, -16, 0], size: [32, 32, 0], uv: { north: { uv: [0, 0], uv_size: [32, 32] } } }] }] }] }
    const { root } = buildGeoRig(plane, mat)
    viewer.setModel({ object: fitObject(root), files: [], frames: 1, tick: () => {}, states: [], state: '', setState: () => {}, dispose: () => {} })
    const r = (viewer as unknown as { renderer: WebGLRenderer }).renderer
    await new Promise((res) => setTimeout(res, 100))
    r.render((viewer as unknown as { scene: never }).scene, (viewer as unknown as { camera: never }).camera)
    // the plane spans about 40..160 px: the outer quarters are opaque green, the middle is cut out
    expect(pixel(r, 50, 100)[3]).toBe(255)
    expect(pixel(r, 150, 100)[3]).toBe(255)
    expect(pixel(r, 100, 100)[3]).toBe(0)
  })
})

describe('SharedRenderer', () => {
  function grid() {
    const container = box(document.createElement('div'), { position: 'relative', width: '400px', height: '200px', overflow: 'auto' })
    const card = (left: number) => box(document.createElement('div'), { position: 'absolute', left: `${left}px`, top: '0', width: '200px', height: '200px' })
    const a = card(0)
    const b = card(200)
    container.append(a, b)
    document.body.append(container)
    const sr = new SharedRenderer()
    const layer = box(document.createElement('div'), { position: 'absolute', left: '0', top: '0', width: '100%', height: '2000px', overflow: 'hidden' })
    container.append(layer)
    sr.attach(container, layer)
    cleanup.push(() => sr.detach())
    const r = (sr as unknown as { renderer: WebGLRenderer }).renderer
    /** Draws for certain: the grid may have drawn by itself already, or be sparing frames. */
    const frame = (ms: number) => (sr.invalidate(), (sr as unknown as { frame: (ms: number) => void }).frame(ms))
    return { sr, a, b, r, frame }
  }
  /** The pixel at a place of the container's view; the canvas starts above it. */
  const shown = (r: WebGLRenderer, x: number, y: number) => {
    const view = r.domElement.parentElement!.parentElement!.getBoundingClientRect()
    return pixel(r, x, y + view.top - r.domElement.getBoundingClientRect().top)
  }
  const cube = () => {
    const m = new Mesh(new BoxGeometry(1.4, 1.4, 1.4), new MeshLambertMaterial({ color: 0xff2020 }))
    return m
  }

  it('draws only when something changes: nothing runs for still models or behind a window', async () => {
    const before = autoRotate.value
    autoRotate.value = false
    cleanup.push(() => (autoRotate.value = before))
    const { sr, a, r } = grid()
    const draws = async () => {
      await new Promise((res) => setTimeout(res, 100)) // what was pending
      const n = r.info.render.frame
      await new Promise((res) => setTimeout(res, 300))
      return r.info.render.frame - n
    }
    const slot = { el: a, object: cube(), still: true }
    await sr.add(slot)
    expect(await draws()).toBe(0)
    expect(r.info.render.frame).toBeGreaterThan(0)
    const moving = { el: a, object: cube() }
    await sr.add(moving)
    expect(await draws()).toBeGreaterThan(2)
    sr.setPaused(true)
    expect(await draws()).toBe(0)
    sr.setPaused(false)
    expect(await draws()).toBeGreaterThan(2)
    sr.remove(moving)
    expect(await draws()).toBe(0)
  })

  it('viewers opened and closed one after another never cost the grid its context', async () => {
    const { r } = grid()
    let lost = 0
    r.domElement.addEventListener('webglcontextlost', () => lost++)
    // Chromium allows 16 contexts: this would evict the oldest, the grid's, if closing didn't give them back.
    for (let i = 0; i < 24; i++) {
      const host = box(document.createElement('div'), { width: '50px', height: '50px' })
      document.body.append(host)
      new Viewer(host).dispose()
      host.remove()
    }
    expect(r.getContext().isContextLost()).toBe(false)
    expect(lost).toBe(0)
  })

  it('draws again on a new context after the browser takes the old one away', async () => {
    const { sr, a, r, frame } = grid()
    await sr.add({ el: a, object: cube() })
    frame(16)
    expect(shown(r, 100, 100)[3]).toBe(255)
    r.forceContextLoss()
    await vi.waitFor(() => expect((sr as unknown as { renderer: WebGLRenderer }).renderer).not.toBe(r))
    const next = (sr as unknown as { renderer: WebGLRenderer }).renderer
    expect(next.domElement.isConnected).toBe(true)
    expect(r.domElement.isConnected).toBe(false)
    expect(next.domElement.width).toBeGreaterThan(0)
    frame(32)
    expect(shown(next, 100, 100)[3]).toBe(255)
  })

  it("detaching releases the context and isn't treated as a loss to recover from", async () => {
    const { sr, r } = grid()
    sr.detach()
    expect(r.getContext().isContextLost()).toBe(true)
    await new Promise((res) => setTimeout(res, 50))
    expect((sr as unknown as { renderer: WebGLRenderer }).renderer).toBe(r)
  })

  it('draws each slot in its own viewport and keeps the button corners clear', async () => {
    const { sr, a, r, frame } = grid()
    const tick = vi.fn()
    await sr.add({ el: a, object: cube(), tick })
    frame(16)
    expect(tick).toHaveBeenCalledWith(16)
    expect(shown(r, 100, 100)[3]).toBe(255)
    // the second card is empty
    expect(shown(r, 300, 100)[3]).toBe(0)
    // top-left 36x40 and top-right 56x40 of the slot are cut out
    const big = new Mesh(new BoxGeometry(3, 3, 3), new MeshLambertMaterial({ color: 0xff2020 }))
    await sr.add({ el: a, object: big })
    frame(32)
    expect(shown(r, 100, 100)[3]).toBe(255)
    expect(shown(r, 10, 10)[3]).toBe(0)
    expect(shown(r, 190, 10)[3]).toBe(0)
    expect(shown(r, 100, 10)[3]).toBe(255)
  })

  it('gray slots are drawn desaturated and translucent', async () => {
    const { sr, a, b, r, frame } = grid()
    await sr.add({ el: a, object: cube() })
    await sr.add({ el: b, object: cube(), gray: true })
    // On a busy machine the second first drawing can wait for the next frame (UPLOAD_BUDGET).
    frame(16)
    frame(32)
    const [cr, cg, cb, ca] = shown(r, 100, 100)
    const [gr, gg, gb, ga] = shown(r, 300, 100)
    expect(ca).toBe(255)
    expect(cr - cg).toBeGreaterThan(60)
    expect(cr - cb).toBeGreaterThan(60)
    expect(ga).toBeGreaterThan(0)
    expect(ga).toBeLessThan(160)
    expect(Math.abs(gr - gg)).toBeLessThan(6)
    expect(Math.abs(gg - gb)).toBeLessThan(6)
  })

  it('removed and off-screen slots are not drawn', async () => {
    const { sr, a, r, frame } = grid()
    const slot = { el: a, object: cube() }
    await sr.add(slot)
    sr.remove(slot)
    frame(16)
    expect(shown(r, 100, 100)[3]).toBe(0)
    a.style.top = '1000px'
    await sr.add(slot)
    const tick = vi.fn()
    await sr.add({ el: a, object: cube(), tick })
    frame(32)
    expect(tick).not.toHaveBeenCalled()
  })

  it('models scroll with their cards before anything is drawn again, and the next cards are drawn already', async () => {
    const { sr, a, b, r, frame } = grid()
    const container = a.parentElement!
    b.style.top = '210px'
    await sr.add({ el: a, object: cube(), still: true })
    await sr.add({ el: b, object: cube(), still: true })
    frame(16)
    const offset = () => r.domElement.getBoundingClientRect().top - a.getBoundingClientRect().top
    const before = offset()
    const draws = r.info.render.frame
    container.scrollTop = 30
    expect(offset()).toBe(before)
    expect(r.info.render.frame).toBe(draws)
    frame(32)
    // Drawn again somewhere else on the canvas, at the same place of the card.
    expect(shown(r, 100, 70)[3]).toBe(255)
    container.scrollTop = 0
    // Below the view, within the margin.
    expect(shown(r, 300, 270)[3]).toBe(255)
    // The canvas sticking out never makes the content longer.
    const height = container.scrollHeight
    container.scrollTop = height
    frame(48)
    expect(container.scrollHeight).toBe(height)
  })
})
