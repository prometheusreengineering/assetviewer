<script setup lang="ts">
import Popover from 'primevue/popover'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { loadProvider } from '../providers'
import { saveData } from '../lazy'
import { PROVIDERS } from '../providers/meta'

const props = defineProps<{ provider: string }>()
const router = useRouter()
const pop = ref<InstanceType<typeof Popover>>()

const options = Object.values(PROVIDERS)
const current = computed(() => options.find((o) => o.id === props.provider) ?? options[0]!)
// Pointing at a provider for a moment starts its download, so the click finds it ready.
let timer: ReturnType<typeof setTimeout> | undefined
const cancel = () => clearTimeout(timer)
function soon(id: string) {
  cancel()
  if (!saveData()) timer = setTimeout(() => void loadProvider(id).catch(() => {}), 80)
}
onBeforeUnmount(cancel)
function pick(id: string) {
  pop.value?.hide()
  if (id !== props.provider) router.push('/' + id)
}
</script>

<template>
  <div>
    <button class="switch" aria-haspopup="true" @click="(e) => pop?.toggle(e)">
      <span class="txt"><strong>{{ current.name }}</strong></span>
      <i class="pi pi-chevron-down" />
    </button>
    <Popover ref="pop">
      <div class="opts">
        <button v-for="o in options" :key="o.id" class="opt" :class="{ on: o.id === provider }" @click="pick(o.id)" @pointerenter="soon(o.id)" @pointerleave="cancel">
          <span class="txt"><strong>{{ o.name }}</strong><small>{{ o.desc }}</small></span>
          <i v-if="o.id === provider" class="pi pi-check" />
        </button>
      </div>
    </Popover>
  </div>
</template>

<style scoped>
.switch, .opt { display: flex; align-items: center; gap: 0.75rem; width: 100%; padding: 0.7rem 0.8rem; background: var(--av-card); color: var(--av-text); border: 1px solid var(--av-border); border-radius: 8px; cursor: pointer; font: inherit; text-align: left; }
.switch:hover, .opt:hover { background: var(--av-hover); }
.txt { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.txt small { opacity: 0.65; }
.opts { display: flex; flex-direction: column; gap: 0.4rem; width: 17rem; }
.opt { border-color: transparent; }
.opt.on { background: var(--av-hover); }
</style>
