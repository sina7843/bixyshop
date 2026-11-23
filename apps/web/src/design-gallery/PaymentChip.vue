<script setup lang="ts">
// Gallery content of design-system/components/PaymentChip/preview.html, rendered with the app's components.
import PaymentChip, { type PaymentStatus } from '@/ds/PaymentChip.vue'

const statuses: PaymentStatus[] = ['confirmed', 'pending', 'unknown', 'failed', 'refunded']
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="row wrap">
      <PaymentChip v-for="s in statuses" :key="s" :status="s" />
    </div>
  </div>
</template>
