<script lang="ts">
import type { Tone } from './StatusChip.vue'

export type FulfillmentStatus = 'queue' | 'progress' | 'followup' | 'done' | 'partial' | 'canceled'

const map: Record<FulfillmentStatus, [Tone, string]> = {
  queue: ['neutral', 'در صف'],
  progress: ['warn', 'در حال انجام'],
  followup: ['err', 'نیازمند پیگیری'],
  done: ['ok', 'واریز شد'],
  canceled: ['neutral', 'لغو شده'],
  partial: ['info', 'بخشی انجام شده'],
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import StatusChip from './StatusChip.vue'

const props = withDefaults(defineProps<{ status?: FulfillmentStatus; size?: 'sm' | 'md' }>(), { status: 'queue' })

const entry = computed(() => map[props.status] || map.queue)
</script>

<template>
  <StatusChip :tone="entry[0]" :size="size" :icon="status === 'queue' ? 'clock' : undefined">{{ entry[1] }}</StatusChip>
</template>
