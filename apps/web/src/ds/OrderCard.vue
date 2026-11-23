<script lang="ts">
export type OrderPaymentStatus = 'confirmed' | 'pending' | 'unknown' | 'failed' | 'refunded'
</script>

<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import BxLink from './_Link.vue'
import Icon from './Icon.vue'
import PaymentChip from './PaymentChip.vue'
import FulfillmentChip from './FulfillmentChip.vue'
import PriceTag from './PriceTag.vue'
import { faDigits } from '@/lib/format'

const props = withDefaults(
  defineProps<{
    id: string
    date?: string
    total: number
    payment?: OrderPaymentStatus
    done?: number
    rows?: number
    items?: string[]
    to?: RouteLocationRaw
    href?: string
  }>(),
  { payment: 'confirmed', done: 0, rows: 1, items: () => [] },
)

// Fulfillment of the whole order is derived from the delivered rows, never passed in.
const fulfillment = computed(() => (props.done === 0 ? 'queue' : props.done < props.rows ? 'partial' : 'done'))
</script>

<template>
  <BxLink :to="to" :href="href" class="bx-ordercard">
    <div class="bx-ordercard__top">
      <span>سفارش <bdi class="bx-id">#{{ id }}</bdi></span>
      <small><slot name="date">{{ date }}</slot></small>
    </div>
    <div class="bx-ordercard__items">
      <span v-for="(item, i) in items" :key="i">{{ item }}</span>
    </div>
    <div class="bx-ordercard__meta">
      <PaymentChip :status="payment" size="sm" />
      <FulfillmentChip :status="fulfillment" size="sm" />
      <span class="bx-ordercard__count">{{ faDigits(done) }} از {{ faDigits(rows) }} ردیف انجام شده</span>
    </div>
    <div class="bx-ordercard__bottom">
      <PriceTag :amount="total" size="sm" />
      <span class="bx-ordercard__more">جزئیات<Icon name="chevron-left" :size="16" /></span>
    </div>
  </BxLink>
</template>
