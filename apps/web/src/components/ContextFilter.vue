<script setup lang="ts">
// C2: says which customer / order a list was opened for, with a way back to the whole list.
import { useRoute, type RouteLocationRaw } from 'vue-router'
import Notice from '@/ds/Notice.vue'

defineProps<{ text: string; value: string; suffix?: string; allTo?: RouteLocationRaw }>()
const route = useRoute()
</script>

<template>
  <Notice tone="info">
    {{ text }} <bdi class="bx-id" dir="ltr">{{ value }}</bdi>{{ suffix }}
    <template #action><RouterLink :to="allTo ?? { path: route.path }" class="ctx-filter__all">نمایش همه</RouterLink></template>
  </Notice>
</template>

<style scoped>
.ctx-filter__all { color: var(--brand-fg); font-weight: 700; text-decoration: none; display: inline-block; padding-block: 12px; margin-block: -12px; }
</style>
