<script lang="ts">
export type TabItem = string | { label: string; count?: number }
</script>

<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { faDigits } from '@/lib/format'

const props = withDefaults(defineProps<{ items?: TabItem[]; variant?: 'line' | 'pill' }>(), {
  items: () => [],
  variant: 'line',
})
const active = defineModel<number>('active', { default: 0 })
const emit = defineEmits<{ change: [index: number] }>()

const root = ref<HTMLElement | null>(null)

const labelOf = (i: TabItem) => (typeof i === 'string' ? i : i.label)
const countOf = (i: TabItem) => (typeof i === 'string' ? undefined : i.count)

// Same as the reference effect: keep the selected tab inside the horizontally scrolling strip.
function reveal() {
  const c = root.value
  const t = c?.querySelector('.is-on')
  if (!c || !t) return
  const cr = c.getBoundingClientRect()
  const tr = t.getBoundingClientRect()
  if (tr.left < cr.left) c.scrollLeft -= cr.left - tr.left + 16
  else if (tr.right > cr.right) c.scrollLeft += tr.right - cr.right + 16
}
onMounted(reveal)
watch([active, () => props.items.length], () => nextTick(reveal))

function select(n: number) {
  if (n === active.value) return
  active.value = n
  emit('change', n)
}

function onKeydown(e: KeyboardEvent) {
  const last = props.items.length - 1
  if (last < 0) return
  const rtl = root.value ? getComputedStyle(root.value).direction === 'rtl' : true
  const step = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key]
  let n: number
  if (step) n = (active.value + step + last + 1) % (last + 1)
  else if (e.key === 'Home') n = 0
  else if (e.key === 'End') n = last
  else return
  e.preventDefault()
  select(n)
  nextTick(() => root.value?.querySelectorAll<HTMLElement>('[role="tab"]')[n]?.focus())
}
</script>

<template>
  <div ref="root" :class="['bx-tabs', `bx-tabs--${variant}`]" role="tablist" @keydown="onKeydown">
    <button
      v-for="(i, n) in items"
      :key="n"
      type="button"
      role="tab"
      :aria-selected="n === active"
      :tabindex="n === active ? 0 : -1"
      :class="['bx-tabs__tab', { 'is-on': n === active }]"
      @click="select(n)"
    >
      {{ labelOf(i) }}<span v-if="countOf(i) !== undefined" class="bx-tabs__count">{{ faDigits(countOf(i)!) }}</span>
    </button>
  </div>
</template>
