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

export interface SlotRect {
  x: number
  y: number
  width: number
  height: number
}

export interface Slot {
  el: HTMLElement
  /** Where the slot is in the scrolled content, if that is known; otherwise `el` is measured. */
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
/** Then previews move at half the rate for a while. (Not at a lower resolution: resizing the canvas stutters more than it saves.) */
const EASE_FOR = 5000
const EASED_FRAME = 30

/** The canvas reaches this far (px) above and below the view, so a scroll finds the next cards drawn. */
const MARGIN = 320
/** Models drawn for the first time upload their textures and meshes; past this many ms a frame leaves the rest to the next. */
const UPLOAD_BUDGET = 6

/**
 * One WebGL context for the whole grid. It draws only when something changed: a model that moves, a scroll, a
 * card that came or went (`invalidate`). Otherwise no frame loop runs.
 * The canvas lies in the scrolled content (`layer` covers all of it) and is moved to the view with every drawing.
 * The browser scrolls by itself, ahead of the page: models then move with their cards however late the next frame
 * is. (Pinned to the view they fell behind.) Each card is drawn into its own scissored viewport.
 */
export class SharedRenderer {
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 1, 12)
  private slots = new Set<Slot>()
  private container: HTMLElement | null = null
  private layer: HTMLElement | null = null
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
  private margin = 0
  private drawnTop = 0
  private scrolledAt = -Infinity
  /** Slots whose shaders are ready, and those drawn at least once. */
  private ready = new WeakSet<Slot>()
  private uploaded = new WeakSet<Slot>()

  private corners: boolean
  private interval: number

  /** `corners`: keep the card buttons' corners clear. `interval`: ms between drawings (small pictures need fewer). */
  constructor({ corners = true, interval = 0 }: { corners?: boolean; interval?: number } = {}) {
    this.corners = corners
    this.interval = interval
    this.renderer = this.createRenderer()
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
    // Asking for a shader's log waits for it to compile; three.js only needs it to print errors.
    r.debug.checkShaderErrors = import.meta.env.DEV
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    Object.assign(r.domElement.style, { position: 'absolute', top: '0', left: '0', display: 'block', willChange: 'transform' })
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

  /** `layer`: an element over all of the scrolled content that clips what sticks out. */
  attach(container: HTMLElement, layer: HTMLElement) {
    this.container = container
    this.layer = layer
    layer.append(this.renderer.domElement)
    this.resize()
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    container.addEventListener('scroll', this.onScroll, { passive: true })
    this.invalidate()
  }

  detach() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.container?.removeEventListener('scroll', this.onScroll)
    this.resizeObserver?.disconnect()
    this.renderer.domElement.remove()
    // Our own release isn't a loss to recover from.
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost)
    releaseRenderer(this.renderer)
    this.container = null
  }

  /** Resolves once the slot can be drawn: its shaders compile in the background instead of holding up a frame. */
  async add(slot: Slot) {
    this.slots.add(slot)
    if (slot.object) await this.renderer.compileAsync(slot.object, this.camera, this.scene).catch(() => {})
    this.ready.add(slot)
    if (this.slots.has(slot)) this.invalidate()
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
    this.scrolledAt = performance.now()
    // The canvas goes along by itself; it only needs drawing again before its end comes into view.
    if (Math.abs(this.container!.scrollTop - this.drawnTop) > this.margin / 2) this.invalidate()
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
    this.margin = Math.min(MARGIN, Math.round(h * 0.4))
    this.renderer.setSize(w, h + 2 * this.margin)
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
    if (!this.dirty && (!moving || ms - this.lastDraw < Math.max(this.interval, ms < this.easedUntil ? EASED_FRAME : 0))) return
    this.dirty = false
    this.lastDraw = ms
    this.draw(ms, moving)
  }

  private draw(ms: number, moving: boolean) {
    // Accumulated, so re-enabling continues from where the spin stopped.
    if (moving && autoRotate.value) this.spin += Math.min(100, ms - (this.lastMs || ms)) * 0.0008
    this.lastMs = ms
    let layerRect: DOMRect | undefined
    const measured = (el: HTMLElement): SlotRect => {
      layerRect ??= this.layer!.getBoundingClientRect()
      const r = el.getBoundingClientRect()
      return { x: r.left - layerRect.left, y: r.top - layerRect.top, width: r.width, height: r.height }
    }
    const r = this.renderer
    // Read once: each read makes the browser bring its layout up to date.
    const top = (this.drawnTop = this.container!.scrollTop)
    // Whole pixels, or the picture blurs.
    const ratio = r.getPixelRatio()
    const origin = Math.round((top - this.margin) * ratio) / ratio
    r.domElement.style.transform = `translateY(${origin}px)`
    const canvasH = this.cssH + 2 * this.margin
    // What is out of view can wait while previews turn and nobody scrolls.
    const beyond = moving && ms - this.scrolledAt > 300 ? 0 : this.margin
    const start = performance.now()
    let waiting = false
    r.setScissorTest(false)
    r.clear()
    r.setScissorTest(true)
    for (const slot of this.slots) {
      const obj = slot.object
      if (!obj || !this.ready.has(slot)) continue
      const rect = slot.place?.() ?? measured(slot.el)
      if (rect.y + rect.height < top - beyond || rect.y > top + this.cssH + beyond || rect.x + rect.width < 0 || rect.x > this.cssW) continue
      if (!this.uploaded.has(slot)) {
        if (performance.now() - start > UPLOAD_BUDGET) {
          waiting = true
          continue
        }
        this.uploaded.add(slot)
      }
      const x = rect.x
      const y = canvasH - (rect.y - origin) - rect.height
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
      for (const [cx, cw] of this.corners ? ([[x, 36], [x + rect.width - 56, 56]] as const) : []) {
        r.setScissor(cx, y + rect.height - 40, cw, 40)
        r.clearColor()
      }
      this.scene.remove(obj)
    }
    if (waiting) this.invalidate()
  }
}
