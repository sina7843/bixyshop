<script setup lang="ts">
import { computed } from 'vue'
import { icons } from './icons'

const props = withDefaults(defineProps<{ name: string; size?: number; stroke?: number; label?: string }>(), { size: 20, stroke: 1.9 })

// Static, trusted SVG path markup from icons.ts (generated from the approved bundle); unknown names fall back to "dots".
const body = computed(() => icons[props.name] ?? icons.dots)
</script>

<template>
  <svg
    class="bx-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="stroke"
    stroke-linecap="round"
    stroke-linejoin="round"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : true"
    v-html="body"
  />
</template>
