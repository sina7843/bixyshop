<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import BxLink from './_Link.vue'
import BxPicture from './_Picture.vue'

// `title` and `meta` are also slots of the same name; the slot wins over the prop.
defineProps<{ image?: string; title?: string; meta?: string; active?: boolean; href?: string; to?: RouteLocationRaw }>()
</script>

<template>
  <BxLink :to="to" :href="href" :class="['bx-cat', active && 'is-on']">
    <BxPicture v-if="image" :src="image" />
    <b><slot name="title">{{ title }}</slot></b>
    <small v-if="$slots.meta || meta"><slot name="meta">{{ meta }}</slot></small>
  </BxLink>
</template>
