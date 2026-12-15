<script lang="ts">
let seq = 0
</script>

<script setup lang="ts">
import { formatToman } from '@/lib/format'
import Button from './Button.vue'

withDefaults(
  defineProps<{
    label?: string
    amount: number
    action?: string
    icon?: string
    note?: string
    disabled?: boolean
    /** visible text under the action while disabled (DS-04) */
    disabledReason?: string
    loading?: boolean
    sticky?: boolean
  }>(),
  { label: 'جمع این بسته', action: 'افزودن به سبد', icon: 'plus', sticky: true },
)

// The bar's single primary action. A disabled/loading native button fires no click, so this never emits then.
const emit = defineEmits<{ action: [] }>()
const reasonId = `bx-buybar-reason-${++seq}`
</script>

<template>
  <div :class="['bx-buybar', { 'is-sticky': sticky }]">
    <div class="bx-buybar__total">
      <small><slot name="label">{{ label }}</slot></small>
      <b>{{ formatToman(amount) }}{{ ' ' }}<span>تومان</span></b>
      <em v-if="$slots.note || note"><slot name="note">{{ note }}</slot></em>
    </div>
    <Button
      variant="primary"
      size="lg"
      :icon="icon"
      :disabled="disabled"
      :loading="loading"
      :aria-describedby="disabled && disabledReason ? reasonId : undefined"
      @click="emit('action')"
    >
      <slot name="action">{{ action }}</slot>
    </Button>
    <small v-if="disabled && disabledReason" :id="reasonId" class="bx-buybar__reason">{{ disabledReason }}</small>
  </div>
</template>
