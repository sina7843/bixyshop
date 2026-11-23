<script lang="ts">
import type { Tone } from './StatusChip.vue'

export type PaymentStatus = 'confirmed' | 'pending' | 'unknown' | 'failed' | 'refunded'

// Financial state only. «پرداخت تأیید شده» = money received; never swap with FulfillmentChip's «واریز شد».
const paymentMap: Record<PaymentStatus, [Tone, string]> = {
  confirmed: ['ok', 'پرداخت تأیید شده'],
  pending: ['warn', 'در انتظار پرداخت'],
  failed: ['err', 'پرداخت ناموفق'],
  refunded: ['info', 'برگشت به کیف پول'],
  unknown: ['warn', 'در حال بررسی پرداخت'],
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import StatusChip from './StatusChip.vue'

const props = withDefaults(defineProps<{ status?: PaymentStatus; size?: 'sm' | 'md' }>(), { status: 'confirmed' })

// Unknown status values fall back to pending, as in the reference.
const entry = computed(() => paymentMap[props.status] || paymentMap.pending)
</script>

<template>
  <StatusChip :tone="entry[0]" :size="size">{{ entry[1] }}</StatusChip>
</template>
