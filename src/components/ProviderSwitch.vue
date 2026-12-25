<script setup lang="ts">
import Popover from 'primevue/popover'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { providers } from '../providers'

const props = defineProps<{ provider: string }>()
const router = useRouter()
const pop = ref<InstanceType<typeof Popover>>()

const options = [
  { id: 'lunar', label: providers.lunar!.name, desc: 'Cosmetics, emotes and resources from the Lunar Client CDN', icon: 'pi pi-moon' },
  { id: 'dawn', label: providers.dawn!.name, desc: 'Cosmetics from the Dawn Client asset CDN', icon: 'pi pi-sun' },
  { id: 'essential', label: providers.essential!.name, desc: 'Cosmetics from your own files', icon: 'pi pi-box' },
  { id: 'polyplus', label: providers.polyplus!.name, desc: 'Cosmetics and emotes from the PolyPlus catalog', icon: 'pi pi-plus-circle' },
  { id: 'laby', label: providers.laby!.name, desc: 'Cosmetics and emotes from the LABY.net catalog', icon: 'pi pi-star' },
  { id: 'badlion', label: providers.badlion!.name, desc: 'Cosmetics from your own files', icon: 'pi pi-shield' },
]
const current = computed(() => options.find((o) => o.id === props.provider) ?? options[0]!)
function pick(id: string) {
  pop.value?.hide()
  if (id !== props.provider) router.push('/' + id)
}
</script>

<template>
  <div>
    <button class="switch" aria-haspopup="true" @click="(e) => pop?.toggle(e)">
      <i :class="current.icon" class="lead" />
      <span class="txt"><strong>{{ current.label }}</strong></span>
      <i class="pi pi-chevron-down" />
    </button>
    <Popover ref="pop">
      <div class="opts">
        <button v-for="o in options" :key="o.id" class="opt" :class="{ on: o.id === provider }" @click="pick(o.id)">
          <i :class="o.icon" class="lead" />
          <span class="txt"><strong>{{ o.label }}</strong><small>{{ o.desc }}</small></span>
          <i v-if="o.id === provider" class="pi pi-check" />
        </button>
      </div>
    </Popover>
  </div>
</template>

<style scoped>
.switch, .opt { display: flex; align-items: center; gap: 0.75rem; width: 100%; padding: 0.7rem 0.8rem; background: var(--av-card); color: var(--av-text); border: 1px solid var(--av-border); border-radius: 8px; cursor: pointer; font: inherit; text-align: left; }
.switch:hover, .opt:hover { background: var(--av-hover); }
.lead { font-size: 1.3rem; color: var(--p-primary-color); }
.txt { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.txt small { opacity: 0.65; }
.opts { display: flex; flex-direction: column; gap: 0.4rem; width: 17rem; }
.opt { border-color: transparent; }
.opt.on { background: var(--av-hover); }
</style>
