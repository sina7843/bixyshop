<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from 'vue'
import Icon from './Icon.vue'
import IconButton from './IconButton.vue'

withDefaults(
  defineProps<{
    title: string
    /** Plain-text actions; the `actions` slot (Buttons) overrides it. */
    actions?: string
    icon?: string
    tone?: 'warn' | 'err'
    width?: number
  }>(),
  { width: 420 },
)

const emit = defineEmits<{ close: [] }>()

// The modal is open while it is mounted: pages render it with v-if inside their own `.bx-scrim`.
const root = useTemplateRef<HTMLElement>('root')
let opener: Element | null = null

onMounted(() => {
  opener = document.activeElement
  root.value?.focus()
  // On the document, so Escape and the focus trap still work after a click on the scrim moved focus to <body>.
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  if (opener instanceof HTMLElement) opener.focus()
})

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

function onKeydown(e: KeyboardEvent) {
  // An open Select inside handles its own Escape (preventDefault) and closes only its list.
  if (e.key === 'Escape') return e.defaultPrevented || emit('close')
  if (e.key !== 'Tab' || !root.value) return
  // Focus trap: Tab wraps between the first and the last focusable element of the dialog.
  const items = [...root.value.querySelectorAll<HTMLElement>(FOCUSABLE)]
  const first = items[0]
  const last = items[items.length - 1]
  if (!first || !last) return e.preventDefault()
  const active = document.activeElement
  const outside = !root.value.contains(active)
  if (e.shiftKey ? outside || active === first || active === root.value : outside || active === last) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
  }
}
</script>

<template>
  <!-- outline:none: the container only receives the initial programmatic focus, it is not a control. -->
  <div
    ref="root"
    class="bx-modal"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    tabindex="-1"
    :style="{ maxWidth: `${width}px`, outline: 'none' }"
  >
    <div class="bx-modal__head">
      <span v-if="icon" :class="['bx-modal__icon', tone && `is-${tone}`]"><Icon :name="icon" :size="22" /></span>
      <h2>{{ title }}</h2>
      <IconButton icon="x" label="بستن" variant="ghost" size="sm" @click="emit('close')" />
    </div>
    <div class="bx-modal__body"><slot /></div>
    <div v-if="$slots.actions || actions" class="bx-modal__actions">
      <slot name="actions">{{ actions }}</slot>
    </div>
  </div>
</template>
