<script lang="ts">
export type PaymentMethodValue = 'gateway' | 'wallet' | 'mixed'
</script>

<script setup lang="ts">
import { computed } from 'vue'
import RadioGroup, { type RadioOption } from './RadioGroup.vue'
import StatusChip from './StatusChip.vue'
import { formatToman } from '@/lib/format'

const props = withDefaults(defineProps<{ walletBalance?: number; total?: number }>(), { walletBalance: 0, total: 0 })

const value = defineModel<PaymentMethodValue>('value', { default: 'gateway' })
const emit = defineEmits<{ change: [value: PaymentMethodValue] }>()

const enough = computed(() => props.walletBalance >= props.total)

const options = computed<RadioOption[]>(() => [
  { value: 'gateway', label: 'درگاه بانکی', description: 'پرداخت کل مبلغ با کارت بانکی (نمونه درگاه)' },
  {
    value: 'wallet',
    label: 'کیف پول',
    description: `موجودی: ${formatToman(props.walletBalance)} تومان`,
    disabled: !enough.value,
    // Rendered as a warn chip through the `aside` slot below.
    aside: enough.value ? undefined : 'موجودی کافی نیست',
  },
  {
    value: 'mixed',
    label: 'کیف پول + درگاه',
    description: `${formatToman(Math.min(props.walletBalance, props.total))} از کیف پول، باقی از درگاه`,
  },
])
</script>

<template>
  <RadioGroup
    v-model:value="value"
    name="pay"
    label="روش پرداخت"
    :options="options"
    variant="card"
    @change="emit('change', $event as PaymentMethodValue)"
  >
    <template #aside="{ option }">
      <StatusChip tone="warn" size="sm" :icon="false">{{ option.aside }}</StatusChip>
    </template>
  </RadioGroup>
</template>
