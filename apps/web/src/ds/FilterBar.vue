<script lang="ts">
export interface FilterChip {
  label: string
  count?: number
  on?: boolean
}
</script>

<script setup lang="ts">
import Icon from './Icon.vue'
import { faDigits } from '@/lib/format'

withDefaults(defineProps<{ search?: string; actions?: string }>(), { search: 'جست‌وجوی شماره سفارش یا آی‌دی' })

// v-model:chips toggles `on`; v-model:query is the search text. Both also work uncontrolled.
const chips = defineModel<FilterChip[]>('chips', { default: () => [] })
const query = defineModel<string>('query', { default: '' })

const emit = defineEmits<{ change: [chips: FilterChip[]]; chip: [chip: FilterChip, index: number]; search: [query: string] }>()

function toggle(index: number) {
  const next = chips.value.map((c, i) => (i === index ? { ...c, on: !c.on } : c))
  chips.value = next
  emit('chip', next[index], index)
  emit('change', next)
}
</script>

<template>
  <div class="bx-filter">
    <div class="bx-filter__search">
      <Icon name="search" :size="18" />
      <input v-model="query" :placeholder="search" :aria-label="search" @keydown.enter="emit('search', query)" />
    </div>
    <div class="bx-filter__chips">
      <button
        v-for="(chip, i) in chips"
        :key="i"
        type="button"
        :class="['bx-fchip', chip.on && 'is-on']"
        :aria-pressed="!!chip.on"
        @click="toggle(i)"
      >
        {{ chip.label }}<span v-if="chip.count !== undefined">{{ faDigits(chip.count) }}</span>
      </button>
    </div>
    <slot name="actions">{{ actions }}</slot>
  </div>
</template>
