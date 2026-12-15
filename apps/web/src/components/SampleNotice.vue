<script setup lang="ts">
// S-08: staging shows sample data by default; say so on every page of the Store (incl. Account) and Admin layouts.
// Not with `?fixture=design`, so the design-QA screenshots stay exactly the boards.
import Notice from '@/ds/Notice.vue'
import { fixturesOn } from '@/fixtures'
import { designSession } from '@/lib/session'

const show = fixturesOn && !designSession
</script>

<template>
  <div v-if="show" class="sample-notice"><Notice tone="info">این صفحه داده‌ی نمونه نشان می‌دهد.</Notice></div>
</template>

<style scoped>
.sample-notice { padding: var(--space-2) var(--space-4) 0; }
</style>
