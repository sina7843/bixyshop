<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    title: string
    actions?: string
    /** Move focus into the sheet when it opens and give it back on close. Off only for static renders (gallery, docs). */
    autoFocus?: boolean
  }>(),
  { autoFocus: true },
)

// The reference always renders the sheet, so `open` defaults to true: `<BottomSheet v-if="show" @close="show = false">`
// and `<BottomSheet v-model:open="show">` both work. The scrim (`.bx-scrim`) belongs to the page, as in the reference.
const open = defineModel<boolean>('open', { default: true })
const emit = defineEmits<{ close: [] }>()

const root = useTemplateRef<HTMLElement>('root')
let opener: HTMLElement | null = null

// ponytail: visibility of the candidates is not checked; filter hidden ones here if a sheet ever holds display:none controls.
const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

function close() {
  open.value = false
  emit('close')
}

function grabFocus() {
  if (!props.autoFocus) return
  opener = document.activeElement as HTMLElement | null
  ;(root.value?.querySelector<HTMLElement>('[autofocus]') ?? root.value)?.focus()
}

function releaseFocus() {
  opener?.focus()
  opener = null
}

function onKeydown(e: KeyboardEvent) {
  const el = root.value
  if (!el || e.defaultPrevented) return
  if (e.key === 'Escape') return close()
  const active = document.activeElement
  if (e.key !== 'Tab' || !el.contains(active)) return
  // aria-modal: Tab cycles inside the sheet.
  const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)]
  const first = items[0] ?? el
  const last = items[items.length - 1] ?? el
  if (active === (e.shiftKey ? first : last) || (e.shiftKey && active === el)) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
  }
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  if (open.value) grabFocus()
})
watch(open, (isOpen) => (isOpen ? grabFocus() : releaseFocus()), { flush: 'post' })
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
  releaseFocus()
})
</script>

<template>
  <div v-if="open" ref="root" class="bx-sheet" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1">
    <span class="bx-sheet__grip" aria-hidden="true" />
    <h2>{{ title }}</h2>
    <div class="bx-sheet__body"><slot /></div>
    <div v-if="$slots.actions || actions" class="bx-sheet__actions">
      <slot name="actions">{{ actions }}</slot>
    </div>
  </div>
</template>
