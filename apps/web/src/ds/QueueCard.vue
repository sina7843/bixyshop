<script lang="ts">
export type QueueState = 'free' | 'claiming' | 'mine' | 'taken' | 'done'
</script>

<script setup lang="ts">
import { faDigits } from '@/lib/format'
import Button from './Button.vue'
import FulfillmentChip, { type FulfillmentStatus } from './FulfillmentChip.vue'
import IconButton from './IconButton.vue'
import Notice from './Notice.vue'
import PaymentChip, { type PaymentStatus } from './PaymentChip.vue'
import VerificationChip, { type VerificationStatus } from './VerificationChip.vue'

const props = withDefaults(
  defineProps<{
    orderId: string
    row: number
    of?: number
    game: string
    service?: string
    /** Package name; the `pkg` slot overrides it. */
    pkg?: string
    account: string
    payment?: PaymentStatus
    verification?: VerificationStatus
    fulfillment?: FulfillmentStatus
    owner?: string
    /** Relative time; the `ago` slot overrides it. */
    ago?: string
    /** Server-driven: the parent moves free -> claiming -> mine | taken after `claim`. */
    state?: QueueState
  }>(),
  { payment: 'confirmed', verification: 'l1', fulfillment: 'queue', state: 'free' },
)

const emit = defineEmits<{ claim: []; deposit: []; copy: [account: string] }>()

const copyLabel = 'کپی آی‌دی'

function copy() {
  // Clipboard is missing on insecure origins and may be denied; the parent still gets `copy` to show feedback.
  navigator.clipboard?.writeText(props.account).catch(() => {})
  emit('copy', props.account)
}
</script>

<template>
  <article :class="['bx-queue', `is-${state}`]">
    <div class="bx-queue__top">
      <span>سفارش <bdi class="bx-id">#{{ orderId }}</bdi>، ردیف {{ faDigits(row) }}{{ of ? ` از ${faDigits(of)}` : '' }}</span>
      <small v-if="$slots.ago || ago"><slot name="ago">{{ ago }}</slot></small>
    </div>
    <div class="bx-queue__main">
      <div class="bx-queue__what">
        <b><slot name="pkg">{{ pkg }}</slot></b>
        <small><bdi>{{ game }}</bdi>{{ service ? `، ${service}` : '' }}</small>
      </div>
      <div class="bx-queue__dest">
        <small>اکانت مقصد</small>
        <bdi class="bx-id">{{ account }}</bdi>
        <IconButton icon="copy" :label="copyLabel" variant="ghost" size="sm" @click="copy" />
      </div>
    </div>
    <div class="bx-queue__dims">
      <div><small>پرداخت</small><PaymentChip :status="payment" size="sm" /></div>
      <div><small>احراز</small><VerificationChip :status="verification" size="sm" /></div>
      <div><small>انجام</small><FulfillmentChip :status="fulfillment" size="sm" /></div>
      <div>
        <small>مسئول</small>
        <b :class="{ 'is-empty': !owner }">{{ owner || 'بدون مسئول' }}</b>
      </div>
    </div>
    <Notice v-if="state === 'taken'" tone="warn" :title="`این ردیف را ${owner} برداشت`">وضعیت تازه نمایش داده شد. برای انجام، ردیف دیگری از صف بردارید.</Notice>
    <div v-if="state === 'free' || state === 'claiming' || state === 'mine'" class="bx-queue__act">
      <Button v-if="state === 'mine'" size="sm" variant="secondary" icon="check" @click="emit('deposit')">ثبت واریز</Button>
      <!-- One element for free and claiming: Button hides the icon and disables itself while loading, and focus survives the state change. -->
      <Button v-else size="sm" variant="primary" icon="hand" :loading="state === 'claiming'" @click="emit('claim')">برداشتن</Button>
    </div>
  </article>
</template>
