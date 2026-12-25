<script setup lang="ts">
import ToggleSwitch from 'primevue/toggleswitch'
import { AmbientLight, DirectionalLight, MOUSE, PerspectiveCamera, Scene, Vector2, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { TrackballControls } from 'three/examples/jsm/controls/TrackballControls.js'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useOutfit } from '../outfit'
import { setWireframe } from '../three/viewer'
import { autoRotate, freeRotate, wireframe } from '../viewPrefs'
import { releaseRenderer } from '../three/releaseRenderer'
import type { CosmeticItem, CosmeticProvider, LoadedModel } from '../providers/types'
import AnimatedImage from './AnimatedImage.vue'

const props = defineProps<{ provider: CosmeticProvider; items: CosmeticItem[] }>()
const emit = defineEmits<{ close: []; remove: [id: string] }>()
const look = computed(() => useOutfit(props.provider))

interface Pane {
  item: CosmeticItem
  model?: LoadedModel
  scene?: Scene
  img?: string
  frames?: { frameW?: number; frameH?: number; frametimeMs: number }
  error?: string
  loading: boolean
}
// shallowRef: panes hold three.js objects, which must not become deep reactive proxies.
const panes = shallowRef<Pane[]>([])
const setPane = (i: number, p: Pane) => (panes.value = panes.value.map((x, j) => (j === i ? p : x)))
const paneEls = ref<HTMLElement[]>([])
const stage = ref<HTMLElement>()
const sync = ref(true)

// ONE renderer and ONE camera for all panes (scissored viewports), so rotate/pan/zoom stay in sync.
let renderer: WebGLRenderer | undefined
let camera: PerspectiveCamera | undefined
let controls: TrackballControls | OrbitControls | undefined
let raf = 0
let token = 0

function teardown() {
  token++
  cancelAnimationFrame(raf)
  controls?.dispose()
  for (const p of panes.value) p.model?.dispose()
  if (renderer) releaseRenderer(renderer)
  renderer = undefined
  controls = undefined
  panes.value = []
}

// Trackball (free rotate) or orbit (upright) controls, per the shared "Free rotate" preference.
function makeControls(free: boolean) {
  if (!renderer || !camera) return
  controls?.dispose()
  camera.up.set(0, 1, 0)
  // Further back than the details panel: panes are narrow.
  camera.position.set(0, 0.6, -5.4)
  camera.lookAt(0, 0, 0)
  if (free) {
    const c = new TrackballControls(camera, renderer.domElement)
    c.rotateSpeed = 3
    c.panSpeed = 0.1
    c.dynamicDampingFactor = 0.1
    controls = c
  } else {
    const c = new OrbitControls(camera, renderer.domElement)
    c.enableDamping = true
    c.dampingFactor = 0.1
    c.maxPolarAngle = Math.PI * 0.95
    c.minPolarAngle = Math.PI * 0.05
    controls = c
  }
  controls.minDistance = 2
  controls.maxDistance = 9
}
watch(freeRotate, makeControls)
watch(wireframe, (on) => panes.value.forEach((p) => p.model && setWireframe(p.model, on)))

async function open() {
  teardown()
  const mine = token
  panes.value = props.items.map((item) => ({ item, loading: true }))
  const host = stage.value!
  const r = (renderer = new WebGLRenderer({ antialias: true, alpha: true }))
  r.setPixelRatio(Math.min(devicePixelRatio, 2))
  r.setClearColor(0x000000, 0)
  Object.assign(r.domElement.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' })
  host.appendChild(r.domElement)
  camera = new PerspectiveCamera(30, 1, 1, 12)
  makeControls(freeRotate.value)
  r.domElement.addEventListener('pointerdown', (e) => controls && (controls.mouseButtons.LEFT = e.shiftKey ? MOUSE.PAN : MOUSE.ROTATE), { capture: true })

  await Promise.all(
    panes.value.map(async (p, i) => {
      try {
        if (p.item.render === '3d') {
          const m = await props.provider.loadModel(p.item)
          if (mine !== token) return m.dispose()
          setWireframe(m, wireframe.value)
          const scene = new Scene()
          scene.add(new AmbientLight(0xffffff, 2.2))
          const key = new DirectionalLight(0xffffff, 1.4)
          key.position.set(-2, 3, -4)
          scene.add(key, m.object)
          setPane(i, { ...p, model: m, scene, loading: false })
        } else if (p.item.render === 'image') {
          const frames = p.item.fields.animated ? await props.provider.imageFrames?.(p.item) : undefined
          const img = await props.provider.imageUrl(p.item)
          if (mine === token) setPane(i, { ...p, img, frames, loading: false })
        } else setPane(i, { ...p, loading: false })
      } catch (e) {
        if (mine === token) setPane(i, { ...p, error: String(e), loading: false })
      }
    }),
  )
  // Closed or reopened while loading: this renderer is gone, and a loop started now would never be cancelled.
  if (mine !== token) return

  let last = 0
  const frame = (ms: number) => {
    raf = requestAnimationFrame(frame)
    const box = host.getBoundingClientRect()
    if (!box.width || !box.height) return
    const w = Math.round(box.width)
    const h = Math.round(box.height)
    const size = r.getSize(new Vector2())
    if (size.x !== w || size.y !== h) {
      r.setSize(w, h, false)
      if (controls instanceof TrackballControls) controls.handleResize()
    }
    controls?.update()
    r.setScissorTest(false)
    r.clear()
    r.setScissorTest(true)
    panes.value.forEach((p, i) => {
      const el = paneEls.value[i]
      if (!p.model || !p.scene || !el) return
      const rect = el.getBoundingClientRect()
      const x = rect.left - box.left
      const y = box.bottom - rect.bottom
      r.setViewport(x, y, rect.width, rect.height)
      r.setScissor(x, y, rect.width, rect.height)
      camera!.aspect = rect.width / rect.height
      camera!.updateProjectionMatrix()
      if (autoRotate.value && last) p.model.object.rotation.y += Math.min(ms - last, 100) * 0.0002
      p.model.tick(sync.value ? ms : ms + i * 377)
      r.render(p.scene, camera!)
    })
    last = ms
  }
  raf = requestAnimationFrame(frame)
}

onMounted(open)
watch(() => props.items.map((it) => it.id).join(), open)
onBeforeUnmount(teardown)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.p-dialog-mask')) emit('close')
}
onMounted(() => addEventListener('keydown', onKey))
onBeforeUnmount(() => removeEventListener('keydown', onKey))

// Field table: every info row of any item; rows whose values differ are highlighted.
const rows = computed(() => {
  const infos = props.items.map((it) => props.provider.info?.(it) ?? {})
  const keys = [...new Set(infos.flatMap((x) => Object.keys(x)))]
  return keys.map((k) => {
    const vals = infos.map((x) => x[k] ?? '—')
    return { key: k, vals, differs: new Set(vals).size > 1 }
  })
})
const onlyDiffs = ref(false)
const shownRows = computed(() => (onlyDiffs.value ? rows.value.filter((r) => r.differs) : rows.value))
const columns = computed(() => ({ gridTemplateColumns: `var(--first) repeat(${props.items.length}, minmax(0, 1fr))` }))
</script>

<template>
  <section class="compare" aria-label="Compare">
    <header class="top">
      <button type="button" class="btn square back" title="Back to the items" aria-label="Back to the items" @click="emit('close')"><i class="pi pi-chevron-left" /></button>
      <h1>Compare <small>{{ items.length }} items</small></h1>
      <div class="toggles">
        <label class="switch-row"><ToggleSwitch v-model="onlyDiffs" /> Only differences</label>
        <label class="switch-row"><ToggleSwitch v-model="autoRotate" /> Rotate</label>
        <label class="switch-row" title="Play animations in step"><ToggleSwitch v-model="sync" /> Sync animations</label>
        <label class="switch-row"><ToggleSwitch v-model="wireframe" /> Wireframe</label>
        <label class="switch-row" title="On: turn them to any angle. Off: they stay upright."><ToggleSwitch v-model="freeRotate" /> Free angle</label>
      </div>
    </header>
    <div class="scroll">
      <div class="sheet" :style="{ minWidth: `${7 + items.length * 11}rem` }">
        <div class="line pics" :style="columns">
          <p class="hint">Drag any model to turn them all. Shift + drag moves them, the wheel zooms.</p>
          <div ref="stage" class="stage" :style="{ gridColumn: `span ${items.length}`, gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }">
            <div v-for="(p, i) in panes" :key="p.item.id" :ref="(el) => (paneEls[i] = el as HTMLElement)" class="pane">
              <AnimatedImage v-if="p.img" :src="p.img" v-bind="p.frames" />
              <div v-else-if="p.item.render === 'file'" class="file"><i class="pi pi-file" /></div>
              <i v-if="p.loading" class="pi pi-spin pi-spinner busy" />
              <p v-if="p.error" class="err">{{ p.error }}</p>
            </div>
          </div>
        </div>
        <div class="line heads" :style="columns">
          <span />
          <div v-for="it in items" :key="it.id" class="head">
            <h2 class="label">{{ it.name }}</h2>
            <div class="acts">
              <button v-if="look.canWear(it)" type="button" class="btn" :class="look.wornIds.value.has(it.id) ? 'lift' : 'main'" @click="look.toggle(it)">{{ look.wornIds.value.has(it.id) ? 'Take off' : 'Wear' }}</button>
              <button type="button" class="btn" :title="`Leave ${it.name} out of the comparison`" @click="emit('remove', it.id)">Remove</button>
            </div>
          </div>
        </div>
        <div class="fields" role="table">
          <div v-for="r in shownRows" :key="r.key" class="line" :class="{ differs: r.differs }" :style="columns" role="row">
            <span class="key" role="rowheader">{{ r.key }}</span>
            <span v-for="(v, i) in r.vals" :key="i" class="val" role="cell">{{ v }}</span>
          </div>
        </div>
        <p class="legend">{{ rows.some((r) => r.differs) ? 'Shaded rows are the ones that differ.' : 'Nothing listed here differs.' }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.compare { display: flex; flex-direction: column; background: var(--av-bg); --first: 9rem; }
.top { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.25rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--av-border); }
h1 { margin: 0; font-size: var(--t-xl); font-weight: 500; }
h1 small { font-size: var(--t-md); font-weight: 450; color: var(--av-mute); }
.toggles { display: flex; flex-wrap: wrap; gap: 0 1.25rem; margin-left: auto; }
.scroll { flex: 1; min-height: 0; overflow: auto; }
.line { display: grid; border-bottom: 1px solid var(--av-border); }
.line > * + * { border-left: 1px solid var(--av-border); }
.hint { align-self: end; margin: 0; padding: 1rem; font-size: var(--t-sm); color: var(--av-mute); }
.stage { position: relative; display: grid; height: 44vh; }
.stage > :deep(canvas) { z-index: 1; cursor: grab; touch-action: none; }
.pane { position: relative; overflow: hidden; display: grid; place-items: center; min-width: 0; }
.pane + .pane { border-left: 1px solid var(--av-border); }
.pane :deep(img) { max-width: 100%; max-height: 100%; }
.busy { position: absolute; font-size: 1.5rem; color: var(--av-mute); }
.err { position: absolute; color: var(--p-red-400); padding: 1rem; font-size: var(--t-sm); }
.file .pi { font-size: 3rem; color: var(--av-mute); }
.head { padding: 1.1rem 1rem; min-width: 0; }
.label { margin: 0 0 0.75rem; font-size: var(--t-lg); font-weight: 500; overflow-wrap: anywhere; }
.acts { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.key, .val { padding: 0.7rem 1rem; font-size: var(--t-md); overflow-wrap: anywhere; color: var(--av-mute); min-width: 0; }
.differs { background: var(--av-card); }
.differs .val { color: var(--av-text); }
.legend { margin: 0; padding: 1rem; font-size: var(--t-sm); color: var(--av-mute); }
@media (max-width: 768px) {
  .compare { --first: 6rem; }
  .toggles { margin-left: 0; }
  .hint, .key, .val, .head { padding: 0.6rem; }
}
</style>
