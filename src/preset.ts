// PrimeVue's Aura theme, with only the components this app uses (all of it is another 100 KB to download first).
import base from '@primeuix/themes/aura/base'
import badge from '@primeuix/themes/aura/badge'
import button from '@primeuix/themes/aura/button'
import checkbox from '@primeuix/themes/aura/checkbox'
import chip from '@primeuix/themes/aura/chip'
import datepicker from '@primeuix/themes/aura/datepicker'
import dialog from '@primeuix/themes/aura/dialog'
import inputnumber from '@primeuix/themes/aura/inputnumber'
import inputtext from '@primeuix/themes/aura/inputtext'
import menu from '@primeuix/themes/aura/menu'
import message from '@primeuix/themes/aura/message'
import multiselect from '@primeuix/themes/aura/multiselect'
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

// The package's types leave out what the module really exports.
const { semantic } = base as unknown as { semantic: { primary: object } }

export const preset = {
  ...base,
  semantic: { ...semantic, primary: { ...semantic.primary, ...frost } },
  components: { badge, button, checkbox, chip, datepicker, dialog, inputnumber, inputtext, menu, message, multiselect, popover, progressbar, progressspinner, ripple, select, selectbutton, slider, togglebutton, toggleswitch, virtualscroller },
  directives: { tooltip },
}
