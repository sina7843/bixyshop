<script setup lang="ts">
// Gallery content of design-system/components/VerificationChip/preview.html, rendered with the app's components.
import VerificationChip from '@/ds/VerificationChip.vue'

const statuses = ['none', 'unverified', 'l1', 'l2', 'pending', 'fix'] as const
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="row wrap">
      <VerificationChip v-for="s in statuses" :key="s" :status="s" />
    </div>
  </div>
</template>
