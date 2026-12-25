import { AmbientLight, DirectionalLight, MOUSE, Mesh, PerspectiveCamera, Scene, WebGLRenderer, type MeshLambertMaterial } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TrackballControls } from 'three/examples/jsm/controls/TrackballControls.js'
import type { LoadedModel } from '../providers/types'
import { releaseRenderer } from './releaseRenderer'

export function setWireframe(model: LoadedModel, on: boolean) {
  model.object.traverse((o) => {
    if (o instanceof Mesh) (o.material as MeshLambertMaterial).wireframe = on
  })
}

/**
 * One canvas with a model, trackball (free rotate) or orbit (upright) controls, Shift+drag pans, and an optional slow
 * spin. It is on screen all the time, so it only draws when something moved.
 */
export class Viewer {
  onFrame?: (model: LoadedModel) => void
  private spinning = true
  private renderer = new WebGLRenderer({ antialias: true, alpha: true })
  private scene = new Scene()
  private camera = new PerspectiveCamera(30, 1, 1, 12)
  private controls?: TrackballControls | OrbitControls
  private model?: LoadedModel
  private raf = 0
  private last = 0
  private dirty = true
  private resize: ResizeObserver
  readonly element: HTMLCanvasElement

  constructor(host: HTMLElement, freeRotate = false) {
    this.scene.add(new AmbientLight(0xffffff, 2.2))
    const key = new DirectionalLight(0xffffff, 1.4)
    key.position.set(-2, 3, -4)
    this.scene.add(key)
    this.camera.position.set(0, 0.5, -4.2)
    const r = this.renderer
    this.element = r.domElement
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    // Not part of the layout: a canvas as wide as its host would keep the host from shrinking.
    Object.assign(r.domElement.style, { position: 'absolute', inset: '0', touchAction: 'none' })
    host.appendChild(r.domElement)
    this.setFreeRotate(freeRotate)
    r.domElement.addEventListener('pointerdown', (e) => this.controls && (this.controls.mouseButtons.LEFT = e.shiftKey ? MOUSE.PAN : MOUSE.ROTATE), { capture: true })
    this.resize = new ResizeObserver(() => {
      const w = host.clientWidth
      const h = host.clientHeight
      if (!w || !h) return
      r.setSize(w, h)
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
      if (this.controls instanceof TrackballControls) this.controls.handleResize()
      // Setting the size clears the canvas; waiting for the next frame would show it empty.
      r.render(this.scene, this.camera)
      this.dirty = true
    })
    this.resize.observe(host)
    const loop = (ms: number) => {
      this.raf = requestAnimationFrame(loop)
      const m = this.model
      if (m) {
        if (this.spinning && this.last) m.object.rotation.y += Math.min(ms - this.last, 100) * 0.0002
        m.tick(ms)
        this.onFrame?.(m)
        if (this.spinning || !m.still) this.dirty = true
      }
      this.last = ms
      this.controls?.update()
      if (!this.dirty) return
      this.dirty = false
      r.render(this.scene, this.camera)
    }
    this.raf = requestAnimationFrame(loop)
  }

  get autoRotate() {
    return this.spinning
  }
  set autoRotate(on: boolean) {
    this.spinning = on
  }

  /** Something about the model changed (its colour, side, wireframe). */
  invalidate = () => {
    this.dirty = true
  }

  /** Swaps the controls (shared "Free angle" preference); the view is reset. */
  setFreeRotate(free: boolean) {
    this.controls?.dispose()
    const el = this.renderer.domElement
    this.camera.up.set(0, 1, 0)
    this.camera.position.set(0, 0.5, -4.2)
    this.camera.lookAt(0, 0, 0)
    if (free) {
      const c = new TrackballControls(this.camera, el)
      c.rotateSpeed = 3
      c.panSpeed = 0.1
      c.dynamicDampingFactor = 0.1
      this.controls = c
    } else {
      const c = new OrbitControls(this.camera, el)
      c.enableDamping = true
      c.dampingFactor = 0.1
      c.maxPolarAngle = Math.PI * 0.95
      c.minPolarAngle = Math.PI * 0.05
      this.controls = c
    }
    this.controls.minDistance = 2
    this.controls.maxDistance = 9
    ;(this.controls as OrbitControls).addEventListener('change', this.invalidate)
    this.dirty = true
  }

  /** Shows `model` instead of the last one, which is disposed. `keepAngle`: at the angle that had turned to. */
  setModel(model: LoadedModel | undefined, keepAngle = true) {
    const old = this.model
    if (old) {
      if (model && keepAngle) model.object.rotation.y = old.object.rotation.y
      this.scene.remove(old.object)
      old.dispose()
    }
    this.model = model
    if (model) this.scene.add(model.object)
    this.dirty = true
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.resize.disconnect()
    this.setModel(undefined)
    this.controls?.dispose()
    releaseRenderer(this.renderer)
  }
}
