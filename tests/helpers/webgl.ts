import { vi } from 'vitest'

/**
 * Stand-in for three's WebGLRenderer in happy-dom (no WebGL). Records render calls so components can be
 * tested for what they draw; real rendering is covered by the browser project. It must not import three:
 * it is loaded from inside the vi.mock('three') factory.
 */
export class FakeWebGLRenderer {
  static instances: FakeWebGLRenderer[] = []
  domElement = document.createElement('canvas')
  renders: { scene: unknown; camera: unknown }[] = []
  size = { x: 0, y: 0 }
  pixelRatio = 1
  disposed = false
  setPixelRatio = vi.fn((r: number) => void (this.pixelRatio = r))
  getPixelRatio = () => this.pixelRatio
  setSize = vi.fn((w: number, h: number) => void Object.assign(this.size, { x: w, y: h }))
  getSize = <V extends { set(x: number, y: number): V }>(v: V) => v.set(this.size.x, this.size.y)
  setClearColor = vi.fn()
  setScissorTest = vi.fn()
  setScissor = vi.fn()
  setViewport = vi.fn()
  setRenderTarget = vi.fn()
  debug = { checkShaderErrors: true }
  compileAsync = vi.fn(async (o: unknown) => o)
  clear = vi.fn()
  clearColor = vi.fn()
  render = vi.fn((scene: unknown, camera: unknown) => void this.renders.push({ scene, camera }))
  dispose = vi.fn(() => void (this.disposed = true))
  forceContextLoss = vi.fn()
  constructor() {
    FakeWebGLRenderer.instances.push(this)
  }
}
