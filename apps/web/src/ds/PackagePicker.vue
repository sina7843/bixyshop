<script lang="ts">
export interface Package {
  id: string
  /** In-game amount, Latin digits (rendered in <bdi>). */
  amount: string
  unit?: string
  price: number
  old?: number
  discount?: string
  note?: string
  disabled?: boolean
  disabledLabel?: string
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { formatToman } from '@/lib/format'
import Icon from './Icon.vue'

const props = withDefaults(defineProps<{ packages?: Package[]; layout?: 'tiles' | 'list'; unit?: string; label?: string }>(), {
  packages: () => [],
  layout: 'tiles',
  unit: '',
  label: 'انتخاب بسته',
})
const selected = defineModel<string>('selected')
const emit = defineEmits<{ change: [id: string] }>()

// Roving tabindex: the checked radio is the tab stop, or the first enabled one when nothing is checked.
const tabStop = computed(() => {
  const enabled = props.packages.filter((p) => !p.disabled)
  return (enabled.find((p) => p.id === selected.value) ?? enabled[0])?.id
})

function select(pkg: Package) {
  if (pkg.disabled || pkg.id === selected.value) return
  selected.value = pkg.id
  emit('change', pkg.id)
}

// Radio keyboard pattern, RTL: Down/Left = next, Up/Right = previous; wraps and skips disabled packages.
function onKeydown(e: KeyboardEvent, i: number) {
  const step = e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowRight' ? -1 : 0
  if (!step) return
  e.preventDefault()
  const n = props.packages.length
  for (let k = 1; k < n; k++) {
    const j = (((i + step * k) % n) + n) % n
    const pkg = props.packages[j]
    if (pkg.disabled) continue
    select(pkg)
    ;((e.currentTarget as HTMLElement).parentElement?.children[j] as HTMLElement | undefined)?.focus()
    return
  }
}
</script>

<template>
  <div :class="['bx-pkgs', `bx-pkgs--${layout}`]" role="radiogroup" :aria-label="label">
    <button
      v-for="(pkg, i) in packages"
      :key="pkg.id"
      type="button"
      role="radio"
      :aria-checked="pkg.id === selected"
      :disabled="pkg.disabled"
      :tabindex="pkg.id === tabStop ? 0 : -1"
      :class="['bx-pkg', { 'is-on': pkg.id === selected, 'is-off': pkg.disabled }]"
      @click="select(pkg)"
      @keydown="onKeydown($event, i)"
    >
      <span v-if="pkg.id === selected" class="bx-pkg__check"><Icon name="check" :size="12" :stroke="3" /></span>
      <span v-if="layout === 'tiles'" class="bx-pkg__coin" aria-hidden="true" />
      <span class="bx-pkg__label">
        <span class="bx-pkg__name">
          <bdi class="bx-pkg__amt">{{ pkg.amount }}</bdi>{{ ' ' }}<span class="bx-pkg__unit">{{ pkg.unit ?? unit }}</span>
        </span>
        <span v-if="pkg.discount || pkg.note" class="bx-pkg__tags">
          <span v-if="pkg.discount" class="bx-pkg__off">{{ pkg.discount }}</span>
          <span v-if="pkg.note" class="bx-pkg__note">{{ pkg.note }}</span>
        </span>
      </span>
      <span class="bx-pkg__price">
        <template v-if="pkg.disabled">{{ pkg.disabledLabel || 'ناموجود' }}</template>
        <template v-else>
          <s v-if="pkg.old">{{ formatToman(pkg.old) }}</s>
          <span class="bx-pkg__now">{{ formatToman(pkg.price) }}{{ ' ' }}<small>تومان</small></span>
        </template>
      </span>
    </button>
  </div>
</template>
