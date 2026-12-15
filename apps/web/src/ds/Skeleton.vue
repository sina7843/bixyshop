<script setup lang="ts">
withDefaults(defineProps<{ width?: number | string; height?: number; radius?: number; circle?: boolean }>(), {
  width: '100%',
  height: 16,
  radius: 8,
})

// React turns numeric style values into px; Vue does not.
const px = (v: number | string) => (typeof v === 'number' ? `${v}px` : v)
</script>

<template>
  <span
    class="bx-skel"
    :style="{ width: px(circle ? height : width), height: px(height), borderRadius: circle ? '50%' : px(radius) }"
    aria-hidden="true"
  />
</template>
