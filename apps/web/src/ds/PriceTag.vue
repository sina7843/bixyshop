<script setup lang="ts">
import { formatToman } from '@/lib/format'

withDefaults(defineProps<{ amount: number; old?: number; size?: 'sm' | 'md' | 'lg'; unit?: string; tone?: 'brand' }>(), {
  size: 'md',
  unit: 'تومان',
})
</script>

<template>
  <span :class="['bx-price', `bx-price--${size}`, tone && `bx-price--${tone}`]">
    <s v-if="old !== undefined" class="bx-price__old">{{ formatToman(old) }}</s>
    <span class="bx-price__now">{{ formatToman(amount) }}</span>
    {{ ' ' }}
    <span class="bx-price__unit">{{ unit }}</span>
  </span>
</template>
