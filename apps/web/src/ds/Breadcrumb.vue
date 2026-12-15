<script lang="ts">
import type { RouteLocationRaw } from 'vue-router'

/** A plain string is an inert crumb (as in the reference); the object form lets pages navigate. */
export type BreadcrumbItem = string | { label: string; to?: RouteLocationRaw; href?: string }
</script>

<script setup lang="ts">
import BxLink from './_Link.vue'
import Icon from './Icon.vue'
import { isTablet } from '@/lib/viewport'

const props = withDefaults(defineProps<{ items?: BreadcrumbItem[] }>(), { items: () => [] })

// DS-10: below 768px only the last two crumbs show; the earlier ones stay as screen-reader text (no hidden tab stops).
const early = (i: number) => !isTablet.value && i < props.items.length - 2

const norm = (item: BreadcrumbItem) => (typeof item === 'string' ? { label: item } : item)
</script>

<template>
  <nav class="bx-crumb" aria-label="مسیر صفحه">
    <template v-for="(item, i) in items.map(norm)" :key="i">
      <Icon v-if="i > 0 && !early(i - 1)" name="chevron-left" :size="14" />
      <span v-if="early(i)" class="bx-sr">{{ item.label }}،</span>
      <span v-else-if="i === items.length - 1" aria-current="page">{{ item.label }}</span>
      <BxLink v-else :to="item.to" :href="item.href">{{ item.label }}</BxLink>
    </template>
  </nav>
</template>
