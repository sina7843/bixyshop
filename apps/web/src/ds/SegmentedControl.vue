<script lang="ts">
export type SegmentedOption = string | { value: string; label: string }
</script>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{ options?: SegmentedOption[]; label?: string; size?: 'sm' | 'md' }>(), {
  options: () => [],
  size: 'md',
})
const emit = defineEmits<{ change: [value: string] }>()
const model = defineModel<string>('value')

const items = computed(() => props.options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)))
// Reference default: the given value, else the first option.
const current = computed(() => model.value ?? items.value[0]?.value)

function select(value: string) {
  if (value === current.value) return
  model.value = value
  emit('change', value)
}

// Radio group keyboard pattern: arrows move focus and selection, wrapping; Left/Right follow the text direction.
function onKeydown(e: KeyboardEvent) {
  const root = e.currentTarget as HTMLElement
  const rtl = getComputedStyle(root).direction === 'rtl'
  const n = items.value.length
  const i = items.value.findIndex((o) => o.value === current.value)
  const step: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }
  let next: number
  if (e.key in step) next = (i + step[e.key] + n) % n
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = n - 1
  else return
  if (!n) return
  e.preventDefault()
  select(items.value[next].value)
  ;(root.children[next] as HTMLElement | undefined)?.focus()
}
</script>

<template>
  <div :class="['bx-seg', `bx-seg--${size}`]" role="radiogroup" :aria-label="label" @keydown="onKeydown">
    <button
      v-for="o in items"
      :key="o.value"
      type="button"
      role="radio"
      :aria-checked="current === o.value"
      :tabindex="current === o.value ? 0 : -1"
      :class="['bx-seg__opt', { 'is-on': current === o.value }]"
      @click="select(o.value)"
    >
      {{ o.label }}
    </button>
  </div>
</template>
