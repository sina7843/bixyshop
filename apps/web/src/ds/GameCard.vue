<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { imageSet } from '@/lib/assets'
import BxLink from './_Link.vue'

withDefaults(
  defineProps<{
    name: string
    cover?: string
    meta?: string
    badge?: string
    layout?: 'tile' | 'row'
    to?: RouteLocationRaw
    href?: string
  }>(),
  { layout: 'tile' },
)
</script>

<template>
  <BxLink :to="to" :href="href" :class="['bx-game', `bx-game--${layout}`]">
    <span class="bx-game__cover" :style="cover ? { backgroundImage: imageSet(cover) } : undefined">
      <span v-if="!cover" class="bx-game__initial">{{ name.slice(0, 1) }}</span>
      <span v-if="$slots.badge || badge" class="bx-game__badge"><slot name="badge">{{ badge }}</slot></span>
    </span>
    <span class="bx-game__text">
      <b dir="auto">{{ name }}</b>
      <small v-if="$slots.meta || meta"><slot name="meta">{{ meta }}</slot></small>
    </span>
  </BxLink>
</template>
