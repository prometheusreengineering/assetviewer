// PrimeVue's Aura theme, with only the components this app uses (all of it is another 100 KB to download first).
import base from '@primeuix/themes/aura/base'
import badge from '@primeuix/themes/aura/badge'
import button from '@primeuix/themes/aura/button'
import checkbox from '@primeuix/themes/aura/checkbox'
import dialog from '@primeuix/themes/aura/dialog'
import inputtext from '@primeuix/themes/aura/inputtext'
import menu from '@primeuix/themes/aura/menu'
import message from '@primeuix/themes/aura/message'
import popover from '@primeuix/themes/aura/popover'
import progressbar from '@primeuix/themes/aura/progressbar'
import progressspinner from '@primeuix/themes/aura/progressspinner'
import ripple from '@primeuix/themes/aura/ripple'
import select from '@primeuix/themes/aura/select'
import selectbutton from '@primeuix/themes/aura/selectbutton'
import slider from '@primeuix/themes/aura/slider'
import togglebutton from '@primeuix/themes/aura/togglebutton'
import toggleswitch from '@primeuix/themes/aura/toggleswitch'
import tooltip from '@primeuix/themes/aura/tooltip'
import virtualscroller from '@primeuix/themes/aura/virtualscroller'

/**
 * The accent: the frost of prometheusreengineer.ing (400, what Aura uses on dark). It can't be read on white, so
 * the light theme (500 and up) has the same hue much darker.
 */
const frost = {
  50: '#f5f8fb', 100: '#f0f5f9', 200: '#e8eff6', 300: '#dbe6f0', 400: '#c8d8e8',
  500: '#4a6a8a', 600: '#3d5873', 700: '#31475d', 800: '#283a4c', 900: '#20303f', 950: '#131d27',
}

/** Neutrals: black with a trace of the frost's blue. In the light theme the same steps are tinted white to ink. */
const surface = {
  0: '#ffffff',
  50: 'light-dark(#f6f9fb, #f8f8f8)',
  100: 'light-dark(#eef3f7, #e6ebf0)',
  200: 'light-dark(#d3dde6, #d3dae2)',
  300: 'light-dark(#b9c7d3, #b3bdc8)',
  400: 'light-dark(#8697a6, #8a96a3)',
  500: 'light-dark(#566675, #5b6673)',
  600: 'light-dark(#41515f, #39424d)',
  700: 'light-dark(#2b3a48, #23272f)',
  800: 'light-dark(#1c2a36, #1a1f27)',
  900: 'light-dark(#0f1a24, #0d0f13)',
  950: 'light-dark(#0a1219, #000000)',
}

// The package's types leave out what the module really exports.
const { primitive, semantic } = base as unknown as { primitive: { borderRadius: object }; semantic: { primary: object; formField: object } }

export const preset = {
  ...base,
  primitive: { ...primitive, borderRadius: { ...primitive.borderRadius, md: '10px', lg: '12px', xl: '18px' } },
  semantic: { ...semantic, surface, primary: { ...semantic.primary, ...frost }, formField: { ...semantic.formField, paddingX: '0.8rem', paddingY: '0.55rem' } },
  components: { badge, button, checkbox, dialog, inputtext, menu, message, popover, progressbar, progressspinner, ripple, select, selectbutton, slider, togglebutton, toggleswitch, virtualscroller },
  directives: { tooltip },
}
