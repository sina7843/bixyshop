<script lang="ts">
import type { Tone } from './StatusChip.vue'

export type ResultStatus = 'success' | 'failed' | 'pending' | 'unknown' | 'canceled'

const statusMap: Record<ResultStatus, { tone: Tone; title: string; icon?: string }> = {
  success: { tone: 'ok', title: 'پرداخت تأیید شده' },
  failed: { tone: 'err', title: 'پرداخت ناموفق بود' },
  pending: { tone: 'warn', title: 'پرداخت در انتظار تأیید' },
  unknown: { tone: 'warn', title: 'نتیجه پرداخت هنوز مشخص نیست' },
  canceled: { tone: 'neutral', title: 'پرداخت لغو شد', icon: 'x-circle' },
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import KeyValueList, { type KeyValueItem } from './KeyValueList.vue'
import StatusChip from './StatusChip.vue'
import BxPicture from './_Picture.vue'

const props = withDefaults(
  defineProps<{
    status?: ResultStatus
    image?: string
    title?: string
    description?: string
    details?: KeyValueItem[]
    actions?: string
  }>(),
  { status: 'success', details: () => [] },
)

const meta = computed(() => statusMap[props.status] || statusMap.success)
const chipText = computed(() =>
  props.status === 'success' ? 'پرداخت تأیید شده' : props.status === 'failed' ? 'ناموفق' : props.status === 'canceled' ? 'لغو شده' : 'در انتظار',
)
</script>

<template>
  <div :class="['bx-result', `bx-result--${status}`]">
    <BxPicture v-if="image" class="bx-result__img" :src="image" eager />
    <StatusChip :tone="meta.tone" :icon="meta.icon">{{ chipText }}</StatusChip>
    <h2 class="bx-result__title"><slot name="title">{{ title || meta.title }}</slot></h2>
    <p v-if="$slots.description || description" class="bx-result__desc"><slot name="description">{{ description }}</slot></p>
    <KeyValueList v-if="details.length > 0" :items="details">
      <template #label="{ item, index }"><slot name="detail-label" :item="item" :index="index">{{ item.label }}</slot></template>
      <template #value="{ item, index }"><slot name="detail-value" :item="item" :index="index">{{ item.value }}</slot></template>
    </KeyValueList>
    <div v-if="$slots.actions || actions" class="bx-result__actions"><slot name="actions">{{ actions }}</slot></div>
  </div>
</template>
