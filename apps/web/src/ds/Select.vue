<script lang="ts">
export interface SelectOption {
  value: string
  label: string
  description?: string
  disabled?: boolean
}
</script>

<script setup lang="ts">
import { computed, ref, useId, useTemplateRef, watch, watchEffect } from 'vue'
import Icon from './Icon.vue'

const props = withDefaults(
  defineProps<{
    label?: string
    options?: (string | SelectOption)[]
    /** Initial value when `value` is not given. */
    defaultValue?: string
    placeholder?: string
    help?: string
    error?: string
    id?: string
    disabled?: boolean
    /** Submits the value with a plain form through a hidden input. */
    name?: string
    size?: 'sm' | 'md'
    /** Accessible name for the trigger when there is no visible label. */
    ariaLabel?: string
  }>(),
  { options: () => [], size: 'md' },
)

const emit = defineEmits<{ change: [value: string] }>()

const value = defineModel<string>('value', { default: '' })
const open = defineModel<boolean>('open', { default: false })
if (!value.value && props.defaultValue != null) value.value = props.defaultValue

const uid = props.id || useId()
const root = useTemplateRef<HTMLElement>('root')
const list = useTemplateRef<HTMLElement>('list')
const act = ref(-1)

const opts = computed<SelectOption[]>(() => props.options.map((x) => (typeof x === 'string' ? { value: x, label: x } : x)))
const cur = computed(() => opts.value.find((x) => x.value === value.value))

// Click outside closes the list.
watchEffect((onCleanup) => {
  if (!open.value) return
  const f = (ev: PointerEvent) => {
    if (root.value && !root.value.contains(ev.target as Node)) open.value = false
  }
  document.addEventListener('pointerdown', f)
  onCleanup(() => document.removeEventListener('pointerdown', f))
})

watch(
  [open, act],
  () => {
    if (open.value && act.value >= 0) list.value?.children[act.value]?.scrollIntoView?.({ block: 'nearest' })
  },
  { flush: 'post' },
)

function openList() {
  if (props.disabled) return
  const k = opts.value.findIndex((x) => x.value === value.value)
  act.value = k >= 0 ? k : opts.value.findIndex((x) => !x.disabled)
  open.value = true
}

function pick(k: number) {
  const x = opts.value[k]
  if (!x || x.disabled) return
  value.value = x.value
  emit('change', x.value)
  open.value = false
}

// Next enabled option from k in direction dir, wrapping around.
function step(k: number, dir: 1 | -1) {
  const n = opts.value.length
  for (let j = 1; j <= n; j++) {
    const q = (k + dir * j + n * j) % n
    if (!opts.value[q]?.disabled) return q
  }
  return k
}

function onKey(ev: KeyboardEvent) {
  const K = ev.key
  if (!open.value) {
    if (K === 'ArrowDown' || K === 'ArrowUp' || K === 'Enter' || K === ' ') {
      ev.preventDefault()
      openList()
    }
    return
  }
  if (K === 'Tab') {
    open.value = false
    return
  }
  if (!['Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(K)) return
  ev.preventDefault()
  if (K === 'Escape') open.value = false
  else if (K === 'ArrowDown') act.value = step(act.value < 0 ? -1 : act.value, 1)
  else if (K === 'ArrowUp') act.value = step(act.value < 0 ? 0 : act.value, -1)
  else if (K === 'Home') act.value = step(-1, 1)
  else if (K === 'End') act.value = step(0, -1)
  else pick(act.value)
}
</script>

<template>
  <div
    ref="root"
    :class="['bx-field', 'bx-select', { 'bx-field--error': error, 'is-open': open, 'is-disabled': disabled, 'bx-select--sm': size === 'sm' }]"
  >
    <label v-if="label" :id="`${uid}-l`" class="bx-field__label" :for="uid">{{ label }}</label>
    <div class="bx-select__anchor">
      <button
        :id="uid"
        type="button"
        class="bx-field__box bx-select__btn"
        :disabled="disabled"
        aria-haspopup="listbox"
        :aria-expanded="open ? 'true' : 'false'"
        :aria-controls="`${uid}-list`"
        :aria-labelledby="label ? `${uid}-l ${uid}` : undefined"
        :aria-label="label ? undefined : ariaLabel"
        :aria-activedescendant="open && act >= 0 ? `${uid}-o${act}` : undefined"
        @click="open ? (open = false) : openList()"
        @keydown="onKey"
      >
        <span :class="['bx-select__value', { 'is-placeholder': !cur }]">{{ cur ? cur.label : placeholder || 'انتخاب کنید' }}</span>
        <span class="bx-field__affix bx-select__chev"><Icon name="chevron-down" :size="18" /></span>
      </button>
      <input v-if="name" type="hidden" :name="name" :value="value" />
      <ul v-if="open" :id="`${uid}-list`" ref="list" class="bx-select__list" role="listbox" :aria-labelledby="label ? `${uid}-l` : undefined" :aria-label="label ? undefined : ariaLabel">
        <li
          v-for="(x, k) in opts"
          :id="`${uid}-o${k}`"
          :key="x.value"
          role="option"
          :aria-selected="x.value === value ? 'true' : 'false'"
          :aria-disabled="x.disabled || undefined"
          :class="['bx-select__opt', { 'is-selected': x.value === value, 'is-active': k === act, 'is-disabled': x.disabled }]"
          @pointerenter="!x.disabled && (act = k)"
          @pointerdown.prevent
          @click="pick(k)"
        >
          <span class="bx-select__opttext">
            <span>{{ x.label }}</span>
            <small v-if="x.description">{{ x.description }}</small>
          </span>
          <Icon v-if="x.value === value" name="check" :size="18" :stroke="2.4" />
        </li>
      </ul>
    </div>
    <div v-if="error || help" :class="['bx-field__help', { 'is-error': error }]"><span>{{ error || help }}</span></div>
  </div>
</template>
