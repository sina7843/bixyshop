<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { imageSet } from '@/lib/assets'
import BxLink from './_Link.vue'

withDefaults(
  defineProps<{
    title?: string
    /** use an Articles asset: *-square for row, *-wide for card */
    image?: string
    imagePosition?: string
    excerpt?: string
    date?: string
    readTime?: string
    layout?: 'card' | 'row'
    to?: RouteLocationRaw
    href?: string
  }>(),
  { imagePosition: 'center', layout: 'card' },
)
</script>

<template>
  <BxLink :to="to" :href="href" :class="['bx-article', `bx-article--${layout}`]">
    <span
      class="bx-article__img"
      :style="image ? { backgroundImage: imageSet(image), backgroundPosition: imagePosition } : undefined"
    />
    <span class="bx-article__body">
      <b><slot name="title">{{ title }}</slot></b>
      <span v-if="$slots.excerpt || excerpt" class="bx-article__ex"><slot name="excerpt">{{ excerpt }}</slot></span>
      <small><slot name="date">{{ date }}</slot><template v-if="$slots.readTime || readTime">{{ '، ' }}<slot name="readTime">{{ readTime }}</slot></template></small>
    </span>
  </BxLink>
</template>
