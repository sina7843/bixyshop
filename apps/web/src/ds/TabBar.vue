<script lang="ts">
import type { RouteLocationRaw } from 'vue-router'

export interface TabBarItem {
  icon: string
  label: string
  badge?: number
  to?: RouteLocationRaw
  href?: string
}
</script>

<script setup lang="ts">
import { faDigits } from '@/lib/format'
import BxLink from './_Link.vue'
import Icon from './Icon.vue'

withDefaults(defineProps<{ items?: TabBarItem[] }>(), {
  items: () => [
    { icon: 'home', label: 'خانه' },
    { icon: 'grid', label: 'بازی‌ها' },
    { icon: 'cart', label: 'سبد', badge: 2 },
    { icon: 'receipt', label: 'سفارش‌ها' },
    { icon: 'user', label: 'حساب' },
  ],
})

/** Index of the current destination. Pages driven by the router bind it one-way from the route. */
const active = defineModel<number>('active', { default: 0 })
const emit = defineEmits<{ change: [index: number] }>()

function select(n: number) {
  if (n === active.value) return
  active.value = n
  emit('change', n)
}
</script>

<template>
  <nav class="bx-tabbar" aria-label="ناوبری اصلی">
    <BxLink
      v-for="(item, n) in items"
      :key="n"
      :to="item.to"
      :href="item.href"
      :class="['bx-tabbar__item', n === active && 'is-on']"
      :aria-current="n === active ? 'page' : undefined"
      @click="select(n)"
    >
      <span class="bx-tabbar__icon">
        <Icon :name="item.icon" :size="22" />
        <span v-if="item.badge" class="bx-tabbar__badge">{{ faDigits(item.badge) }}</span>
      </span>
      <span class="bx-tabbar__label">{{ item.label }}</span>
    </BxLink>
  </nav>
</template>
