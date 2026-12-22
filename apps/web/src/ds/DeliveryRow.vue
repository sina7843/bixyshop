<script lang="ts">
export interface DeliveryAccountItem {
  label: string
  value: string | number
  ltr?: boolean
}
export type DeliveryPaymentStatus = 'confirmed' | 'pending' | 'unknown' | 'failed' | 'refunded'
export type DeliveryFulfillmentStatus = 'queue' | 'progress' | 'followup' | 'done' | 'partial' | 'canceled'
</script>

<script setup lang="ts">
import { faDigits } from '@/lib/format'
import FulfillmentChip from './FulfillmentChip.vue'
import PaymentChip from './PaymentChip.vue'

withDefaults(
  defineProps<{
    index: number
    of?: number
    pkg?: string
    game: string
    account?: DeliveryAccountItem[]
    payment?: DeliveryPaymentStatus
    /** null: not paid yet, no chip */
    fulfillment?: DeliveryFulfillmentStatus | null
    updated?: string
    note?: string
  }>(),
  { account: () => [], payment: 'confirmed', fulfillment: 'queue' },
)
</script>

<template>
  <div :class="['bx-delivery', fulfillment && `is-${fulfillment}`]">
    <div class="bx-delivery__head">
      <span class="bx-delivery__idx">ردیف {{ faDigits(index) }}{{ of ? ` از ${faDigits(of)}` : '' }}</span>
      <FulfillmentChip v-if="fulfillment" :status="fulfillment" size="sm" />
    </div>
    <div class="bx-delivery__title">
      <b><slot name="pkg">{{ pkg }}</slot></b>
      <small dir="auto">{{ game }}</small>
    </div>
    <dl class="bx-delivery__acct">
      <div v-for="(a, i) in account" :key="i">
        <dt>{{ a.label }}</dt>
        <dd :dir="a.ltr ? 'ltr' : undefined">{{ a.value }}</dd>
      </div>
    </dl>
    <div class="bx-delivery__foot">
      <PaymentChip :status="payment" size="sm" />
      <small v-if="$slots.updated || updated"><slot name="updated">{{ updated }}</slot></small>
    </div>
    <div v-if="$slots.note || note" class="bx-delivery__note"><slot name="note">{{ note }}</slot></div>
  </div>
</template>
