<script setup lang="ts">
// Gallery content of design-system/components/FilterBar/preview.html, rendered with the app's components.
import { ref } from 'vue'
import FilterBar, { type FilterChip } from '@/ds/FilterBar.vue'

const chips = ref<FilterChip[]>([
  { label: 'صف من', count: 3, on: true },
  { label: 'بدون مسئول', count: 9 },
  { label: 'نیازمند پیگیری', count: 2 },
  { label: 'PUBG Mobile' },
])
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <FilterBar v-model:chips="chips" />
  </div>
</template>
