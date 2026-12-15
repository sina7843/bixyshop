<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 18 })
</script>

<template>
  <span class="bx-spinner" :style="{ width: `${size}px`, height: `${size}px` }" role="status" aria-label="در حال بارگذاری" />
</template>
