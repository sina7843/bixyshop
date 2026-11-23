<script setup lang="ts">
// Gallery content of design-system/components/FulfillmentChip/preview.html, rendered with the app's components.
import FulfillmentChip, { type FulfillmentStatus } from '@/ds/FulfillmentChip.vue'

const statuses: FulfillmentStatus[] = ['queue', 'progress', 'followup', 'done', 'partial', 'canceled']
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="row wrap">
      <FulfillmentChip v-for="s in statuses" :key="s" :status="s" />
    </div>
  </div>
</template>
