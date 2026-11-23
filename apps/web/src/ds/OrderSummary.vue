<script lang="ts">
export interface OrderSummaryLine {
  label: string
  /** A number is formatted as a toman amount (never rounded); a string is shown as is. */
  value?: number | string
  sign?: string
  tone?: 'ok' | 'warn'
}

export interface OrderSummarySplit {
  wallet: number
  gateway: number
}
</script>

<script setup lang="ts">
import { formatToman } from '@/lib/format'
import Icon from './Icon.vue'

withDefaults(
  defineProps<{
    title?: string
    lines?: OrderSummaryLine[]
    total: number
    totalLabel?: string
    split?: OrderSummarySplit
    footer?: string
  }>(),
  { title: 'خلاصه پرداخت', lines: () => [], totalLabel: 'مبلغ قابل پرداخت' },
)
</script>

<template>
  <section class="bx-summary">
    <h3 class="bx-summary__title"><slot name="title">{{ title }}</slot></h3>
    <dl class="bx-summary__lines">
      <div v-for="(line, i) in lines" :key="i" :class="line.tone && `is-${line.tone}`">
        <dt>{{ line.label }}</dt>
        <dd>
          <template v-if="typeof line.value === 'number'">{{ line.sign }}{{ formatToman(line.value) }}{{ ' ' }}<small>تومان</small></template>
          <template v-else>{{ line.value }}</template>
        </dd>
      </div>
    </dl>
    <div class="bx-summary__total">
      <span><slot name="totalLabel">{{ totalLabel }}</slot></span>
      <b>{{ formatToman(total) }}{{ ' ' }}<small>تومان</small></b>
    </div>
    <div v-if="split" class="bx-summary__split">
      <div>
        <Icon name="wallet" :size="16" />
        <span>از کیف پول</span>
        <b>{{ formatToman(split.wallet) }}</b>
      </div>
      <div>
        <Icon name="computer" :size="16" />
        <span>از درگاه</span>
        <b>{{ formatToman(split.gateway) }}</b>
      </div>
    </div>
    <slot name="footer">{{ footer }}</slot>
  </section>
</template>
