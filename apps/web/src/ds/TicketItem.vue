<script lang="ts">
import type { Tone } from './StatusChip.vue'

export type TicketStatus = 'open' | 'answered' | 'waiting' | 'closed'

/** status → [StatusChip tone, label]; pages use it to build a matching StatusChip. */
export const ticketStatus: Record<TicketStatus, [Tone, string]> = {
  open: ['info', 'باز'],
  answered: ['ok', 'پاسخ داده شد'],
  waiting: ['warn', 'در انتظار پاسخ'],
  closed: ['neutral', 'بسته شد'],
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import BxLink from './_Link.vue'
import Icon from './Icon.vue'
import StatusChip from './StatusChip.vue'

const props = withDefaults(
  defineProps<{
    subject?: string
    orderRef?: string
    /** row number within the order, Latin digits (D20): renders «سفارش 1042، ردیف 2» */
    rowRef?: string
    status?: TicketStatus
    updated?: string
    unread?: boolean
    to?: RouteLocationRaw
    href?: string
  }>(),
  { status: 'open' },
)

const chip = computed(() => ticketStatus[props.status] || ticketStatus.open)
</script>

<template>
  <BxLink :to="to" :href="href" :class="['bx-ticket', unread && 'is-unread']">
    <span class="bx-ticket__icon"><Icon name="ticket" :size="20" /></span>
    <span class="bx-ticket__main">
      <b><slot name="subject">{{ subject }}</slot><span v-if="unread" class="bx-sr">{{ ' ' }}پاسخ خوانده‌نشده</span></b>
      <small><template v-if="orderRef">{{ 'سفارش ' }}<bdi class="bx-id">{{ orderRef }}</bdi><template v-if="rowRef">{{ '، ردیف ' }}<bdi class="bx-id">{{ rowRef }}</bdi></template>{{ '، ' }}</template><slot name="updated">{{ updated }}</slot></small>
    </span>
    <StatusChip :tone="chip[0]" size="sm">{{ chip[1] }}</StatusChip>
  </BxLink>
</template>
