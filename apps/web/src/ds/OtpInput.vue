<script setup lang="ts">
import { computed } from 'vue'
import { faDigits } from '@/lib/format'

const props = withDefaults(defineProps<{ length?: number; error?: boolean; disabled?: boolean; label?: string }>(), {
  length: 5,
  label: 'کد تأیید',
})

/** The code as one string of Latin digits, filled from the first cell without gaps. */
const model = defineModel<string>('value', { default: '' })
const emit = defineEmits<{ change: [value: string] }>()

// Persian (U+06F0..) and Arabic (U+0660..) digits become Latin: the low 4 bits of the code point are the digit.
const clean = (s: string) => s.replace(/[۰-۹٠-٩]/g, (c) => String(c.charCodeAt(0) & 15)).replace(/\D/g, '')

const digits = computed(() => clean(String(model.value)).slice(0, props.length).split(''))

function focusCell(el: HTMLInputElement, i: number) {
  const cell = el.parentElement?.children[Math.max(0, Math.min(i, props.length - 1))]
  if (cell instanceof HTMLInputElement) cell.focus()
}

function commit(el: HTMLInputElement, i: number, next: string[]) {
  const value = next.slice(0, props.length).join('')
  // Vue only patches a cell whose bound value changed, so the edited cell is put back by hand.
  el.value = value[i] ?? ''
  if (value === model.value) return
  model.value = value
  emit('change', value)
}

/** Writes typed or pasted digits starting at cell `i` (or at the first empty cell when `i` is past it). */
function write(el: HTMLInputElement, i: number, typed: string) {
  const at = Math.min(i, digits.value.length)
  const next = [...digits.value]
  next.splice(at, typed.length, ...typed)
  commit(el, i, next)
  focusCell(el, at + typed.length)
}

function onInput(e: Event, i: number) {
  const el = e.target as HTMLInputElement
  const typed = clean(el.value)
  if (typed) return write(el, i, typed)
  // Emptied on purpose (Backspace/Delete/cut): drop that digit. A non-digit character changes nothing.
  commit(el, i, el.value ? digits.value : digits.value.filter((_, n) => n !== i))
}

function onKeydown(e: KeyboardEvent, i: number) {
  const el = e.target as HTMLInputElement
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    focusCell(el, i + (e.key === 'ArrowLeft' ? -1 : 1))
  } else if (e.key === 'Backspace' && !el.value && i > 0) {
    e.preventDefault()
    commit(el, i, digits.value.filter((_, n) => n !== i - 1))
    focusCell(el, i - 1)
  }
}

function onPaste(e: ClipboardEvent, i: number) {
  e.preventDefault()
  const typed = clean(e.clipboardData?.getData('text') ?? '')
  if (typed) write(e.target as HTMLInputElement, i, typed)
}
</script>

<template>
  <div :class="['bx-otp', { 'is-error': error, 'is-disabled': disabled }]" role="group" :aria-label="label" dir="ltr">
    <input
      v-for="(_, i) in length"
      :key="i"
      :class="['bx-otp__cell', { 'is-active': i === digits.length && !disabled }]"
      inputmode="numeric"
      maxlength="1"
      autocomplete="one-time-code"
      :value="digits[i] ?? ''"
      :disabled="disabled"
      :aria-label="`رقم ${faDigits(i + 1)}`"
      @focus="($event.target as HTMLInputElement).select()"
      @input="onInput($event, i)"
      @keydown="onKeydown($event, i)"
      @paste="onPaste($event, i)"
    />
  </div>
</template>
