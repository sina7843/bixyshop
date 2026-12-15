<script setup lang="ts">
// ST-03: a list whose filter or search leaves nothing. «پاک کردن فیلترها» resets them (the page decides how).
import { Button, EmptyState } from '@/ds'

defineEmits<{ clear: [] }>()
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: ST-03 -->
  <EmptyState size="sm" title="موردی پیدا نشد" description="فیلترها را تغییر دهید.">
    <template #action><Button variant="secondary" size="sm" icon="x" @click="$emit('clear')">پاک کردن فیلترها</Button></template>
  </EmptyState>
</template>
