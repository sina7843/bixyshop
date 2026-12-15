<script lang="ts">
import type { Tone } from './StatusChip.vue'

export type VerificationStatus = 'none' | 'unverified' | 'l1' | 'l2' | 'pending' | 'fix'

const map: Record<VerificationStatus, [Tone, string]> = {
  none: ['neutral', 'احراز لازم نیست'],
  l1: ['info', 'احراز سطح ۱'],
  l2: ['info', 'احراز سطح ۲'],
  pending: ['warn', 'احراز در انتظار'],
  fix: ['err', 'احراز نیازمند اصلاح'],
  unverified: ['neutral', 'احرازنشده'],
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import StatusChip from './StatusChip.vue'

const props = withDefaults(defineProps<{ status?: VerificationStatus; size?: 'sm' | 'md' }>(), { status: 'l1' })

const entry = computed(() => map[props.status] || map.none)
</script>

<template>
  <StatusChip :tone="entry[0]" :size="size" icon="shield">{{ entry[1] }}</StatusChip>
</template>
