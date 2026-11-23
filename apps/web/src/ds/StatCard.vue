<script setup lang="ts">
import Icon from './Icon.vue'

withDefaults(
  defineProps<{
    label?: string
    value?: string
    hint?: string
    icon?: string
    tone?: 'brand' | 'ok' | 'warn' | 'err'
  }>(),
  { tone: 'brand' },
)
</script>

<template>
  <div :class="['bx-stat', `bx-stat--${tone}`]">
    <span v-if="icon" class="bx-stat__icon"><Icon :name="icon" :size="20" /></span>
    <small><slot name="label">{{ label }}</slot></small>
    <b><slot name="value">{{ value }}</slot></b>
    <em v-if="$slots.hint || hint"><slot name="hint">{{ hint }}</slot></em>
  </div>
</template>
