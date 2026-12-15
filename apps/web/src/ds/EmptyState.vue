<script setup lang="ts">
import BxPicture from './_Picture.vue'

withDefaults(
  defineProps<{ image?: string; title?: string; description?: string; action?: string; secondary?: string; size?: 'sm' | 'md' | 'lg' }>(),
  { size: 'md' },
)
</script>

<template>
  <div :class="['bx-empty', `bx-empty--${size}`]">
    <BxPicture v-if="image" class="bx-empty__img" :src="image" />
    <div class="bx-empty__title"><slot name="title">{{ title }}</slot></div>
    <p v-if="$slots.description || description" class="bx-empty__desc"><slot name="description">{{ description }}</slot></p>
    <div v-if="$slots.action || action || $slots.secondary || secondary" class="bx-empty__actions">
      <slot name="action">{{ action }}</slot>
      <slot name="secondary">{{ secondary }}</slot>
    </div>
  </div>
</template>
