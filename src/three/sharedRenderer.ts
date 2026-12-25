import {
  AmbientLight,
  DirectionalLight,
  Mesh,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import { autoRotate } from '../viewPrefs'
import { releaseRenderer } from './releaseRenderer'

const fullRatio = () => Math.min(window.devicePixelRatio, 2)

export interface SlotRect {
  x: number
  y: number
  width: number
  height: number
}

export interface Slot {
  el: HTMLElement
  /** Where the slot is in the container's visible part, when that is known; otherwise `el` is measured. */
  place?: () => SlotRect
  /** Never changes by itself, so it needs no redraw while nothing else does. */
  still?: boolean
  object: Object3D | null
  tick?: (ms: number) => void
  /** Draw faded to gray (unselected / filtered-out cards). */
  gray?: boolean
}

// Gray slots are rendered to an offscreen target first, then drawn desaturated and translucent.
const GRAY_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }'
const GRAY_FRAG = `
uniform sampler2D map; varying vec2 vUv;
void main() {
  vec4 c = texture2D(map, vUv);
  float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  gl_FragColor = vec4(vec3(l), c.a * 0.4);
  #include <colorspace_fragment>
}`

/** Frames further apart than this (ms, on average) mean the GPU can't keep up. */
const SLOW_FRAME = 24
/** Then previews move at half the rate for a while, and are drawn coarser during a scroll. */
const EASE_FOR = 5000
const EASED_FRAME = 30
const EASED_SCALE = 0.6

/**
 * One WebGL context for the whole grid. It draws only when something changed: a model that moves, a scroll, a
 * card that came or went (`invalidate`). Otherwise no frame loop runs.
 * A zero-height sticky wrapper keeps the canvas pinned over
 * the scroll container's viewport (compositor-driven, so it never lags the cards), and each card
 * is drawn into its own scissored viewport.
 */
export class SharedRenderer {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 1, 12)
  private slots = new Set<Slot>()
  private container: HTMLElement | null = null
  private wrapper: HTMLElement
  private resizeObserver?: ResizeObserver
  private raf = 0
  private grayRt?: WebGLRenderTarget
  private grayScene = new Scene()
  private grayQuad = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({ uniforms: { map: { value: null } }, vertexShader: GRAY_VERT, fragmentShader: GRAY_FRAG, transparent: true, depthTest: false }),
  )
  private grayCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private cssW = 0
  private cssH = 0
  private dirty = true
  private paused = false
  private frameMs = 16
  private lastFrame = 0
  private lastDraw = 0
  private easedUntil = 0
  private scrollEnd?: ReturnType<typeof setTimeout>

  constructor() {
    this.renderer = this.createRenderer()
    this.wrapper = document.createElement('div')
    Object.assign(this.wrapper.style, { position: 'sticky', top: '0', left: '0', height: '0', width: '100%', zIndex: '2', pointerEvents: 'none' })
    this.wrapper.appendChild(this.renderer.domElement)

    this.grayScene.add(this.grayQuad)
    this.grayQuad.frustumCulled = false
    this.scene.add(new AmbientLight(0xffffff, 2.2))
    const key = new DirectionalLight(0xffffff, 1.4)
    key.position.set(-2, 3, -4)
    this.scene.add(key)
    // Models face -z, so look at them from the front.
    this.camera.position.set(0, 0.5, -4.2)
    this.camera.lookAt(0, 0, 0)
  }

  private createRenderer() {
    const r = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
    r.setClearColor(0x000000, 0)
    r.setPixelRatio(fullRatio())
    Object.assign(r.domElement.style, { position: 'absolute', top: '0', left: '0', display: 'block' })
    r.domElement.addEventListener('webglcontextlost', this.onContextLost)
    return r
  }

  // The browser took the context away (too many contexts, a GPU reset) and an evicted one never comes back. A new
  // renderer re-uploads every model and texture by itself, since its resources are tracked per renderer.
  private onContextLost = () => {
    const old = this.renderer
    let next: WebGLRenderer
    try {
      next = this.createRenderer()
    } catch (e) {
      // No context to be had right now; the grid stays blank rather than the page breaking.
      console.warn('Could not recreate the WebGL context', e)
      return
    }
    old.domElement.removeEventListener('webglcontextlost', this.onContextLost)
    old.dispose()
    old.domElement.replaceWith(next.domElement)
    this.renderer = next
    this.cssW = this.cssH = 0
    this.resize()
  }

  attach(container: HTMLElement) {
    this.container = container
    container.prepend(this.wrapper)
    this.resize()
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    container.addEventListener('scroll', this.onScroll, { passive: true })
    this.invalidate()
  }

  detach() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    clearTimeout(this.scrollEnd)
    this.container?.removeEventListener('scroll', this.onScroll)
    this.resizeObserver?.disconnect()
    this.wrapper.remove()
    // Our own release isn't a loss to recover from.
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost)
    releaseRenderer(this.renderer)
    this.container = null
  }

  add(slot: Slot) {
    this.slots.add(slot)
    this.invalidate()
  }

  remove(slot: Slot) {
    this.slots.delete(slot)
    this.invalidate()
  }

  /** Something visible changed: draw on the next frame. */
  invalidate() {
    this.dirty = true
    this.schedule()
  }

  /** Holds all movement (a window covers the grid). Changes are still drawn. */
  setPaused(paused: boolean) {
    this.paused = paused
    this.invalidate()
  }

  private schedule() {
    if (!this.raf && this.container) this.raf = requestAnimationFrame(this.frame)
  }

  private onScroll = () => {
    if (performance.now() < this.easedUntil) {
      this.renderer.setPixelRatio(fullRatio() * EASED_SCALE)
      clearTimeout(this.scrollEnd)
      this.scrollEnd = setTimeout(() => {
        this.renderer.setPixelRatio(fullRatio())
        this.invalidate()
      }, 150)
    }
    this.invalidate()
  }

  private get moving() {
    if (this.paused || !this.slots.size) return false
    if (autoRotate.value) return true
    for (const s of this.slots) if (!s.still) return true
    return false
  }

  private resize() {
    const c = this.container
    if (!c) return
    const w = c.clientWidth
    const h = c.clientHeight
    if (w === this.cssW && h === this.cssH) return
    this.cssW = w
    this.cssH = h
    this.renderer.setSize(w, h)
    this.invalidate()
  }

  private renderGray(r: WebGLRenderer, w: number, h: number) {
    const pr = r.getPixelRatio()
    const pw = Math.max(1, Math.round(w * pr))
    const ph = Math.max(1, Math.round(h * pr))
    const rt = (this.grayRt ??= new WebGLRenderTarget(pw, ph, { samples: 4 }))
    if (rt.width !== pw || rt.height !== ph) rt.setSize(pw, ph)
    r.setRenderTarget(rt)
    r.setScissorTest(false)
    r.setClearColor(0x000000, 0)
    r.clear()
    r.render(this.scene, this.camera)
    r.setRenderTarget(null)
    r.setScissorTest(true)
    ;(this.grayQuad.material as ShaderMaterial).uniforms.map!.value = rt.texture
    r.render(this.grayScene, this.grayCam)
  }

  private spin = 0
  private lastMs = 0

  private frame = (ms: number) => {
    this.raf = 0
    if (!this.container || !this.cssW || !this.cssH) return
    const moving = this.moving
    if (moving) this.schedule()
    // How long frames really take, while they follow one another.
    const gap = ms - this.lastFrame
    if (gap > 0 && gap < 250) this.frameMs += (gap - this.frameMs) * 0.1
    this.lastFrame = ms
    if (this.frameMs > SLOW_FRAME) {
      this.easedUntil = ms + EASE_FOR
      this.frameMs = 16
    }
    if (!this.dirty && (!moving || (ms < this.easedUntil && ms - this.lastDraw < EASED_FRAME))) return
    this.dirty = false
    this.lastDraw = ms
    this.draw(ms, moving)
  }

  private draw(ms: number, moving: boolean) {
    // Accumulated, so re-enabling continues from where the spin stopped.
    if (moving && autoRotate.value) this.spin += Math.min(100, ms - (this.lastMs || ms)) * 0.0008
    this.lastMs = ms
    let canvasRect: DOMRect | undefined
    // The scrollable's inside as the canvas shows it.
    const measured = (el: HTMLElement): SlotRect => {
      canvasRect ??= this.renderer.domElement.getBoundingClientRect()
      const r = el.getBoundingClientRect()
      return { x: r.left - canvasRect.left, y: r.top - canvasRect.top, width: r.width, height: r.height }
    }
    const r = this.renderer
    r.setScissorTest(false)
    r.clear()
    r.setScissorTest(true)
    for (const slot of this.slots) {
      const obj = slot.object
      if (!obj) continue
      const rect = slot.place?.() ?? measured(slot.el)
      if (rect.y + rect.height < 0 || rect.y > this.cssH || rect.x + rect.width < 0 || rect.x > this.cssW) continue
      const x = rect.x
      const y = this.cssH - rect.y - rect.height
      r.setViewport(x, y, rect.width, rect.height)
      r.setScissor(x, y, rect.width, rect.height)
      this.camera.aspect = rect.width / rect.height
      this.camera.updateProjectionMatrix()
      obj.rotation.y = this.spin
      slot.tick?.(ms)
      this.scene.add(obj)
      if (slot.gray) this.renderGray(r, rect.width, rect.height)
      else r.render(this.scene, this.camera)
      // This canvas sits above the cards, so a model would cover the card's checkbox (top left) and bookmark
      // (top right): cut those corners out so the buttons show through.
      for (const [cx, cw] of [[x, 36], [x + rect.width - 56, 56]] as const) {
        r.setScissor(cx, y + rect.height - 40, cw, 40)
        r.clearColor()
      }
      this.scene.remove(obj)
    }
  }
}
