<script setup lang="ts">
import { computed } from 'vue'
import { faDigits } from '@/lib/format'
import IconButton from './IconButton.vue'

const props = withDefaults(defineProps<{ pages?: number }>(), { pages: 5 })
const page = defineModel<number>('page', { default: 1 })
const emit = defineEmits<{ change: [page: number] }>()

const GAP = '…'
const items = computed(() => {
  const l: (number | typeof GAP)[] = []
  for (let i = 1; i <= props.pages; i++) {
    if (i === 1 || i === props.pages || Math.abs(i - page.value) <= 1) l.push(i)
    else if (l[l.length - 1] !== GAP) l.push(GAP)
  }
  return l
})

function go(p: number) {
  if (p < 1 || p > props.pages || p === page.value) return
  page.value = p
  emit('change', p)
}
</script>

<template>
  <nav class="bx-pages" aria-label="صفحه‌بندی">
    <IconButton icon="chevron-right" label="صفحه قبل" variant="ghost" size="sm" :disabled="page === 1" @click="go(page - 1)" />
    <template v-for="(i, n) in items" :key="n">
      <span v-if="i === GAP" class="bx-pages__gap">…</span>
      <button v-else :class="['bx-pages__p', { 'is-on': i === page }]" :aria-current="i === page ? 'page' : undefined" @click="go(i)">
        {{ faDigits(i) }}
      </button>
    </template>
    <IconButton icon="chevron-left" label="صفحه بعد" variant="ghost" size="sm" :disabled="page === pages" @click="go(page + 1)" />
  </nav>
</template>
