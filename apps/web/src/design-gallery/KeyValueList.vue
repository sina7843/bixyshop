<script setup lang="ts">
// Gallery content of design-system/components/KeyValueList/preview.html, rendered with the app's components.
import KeyValueList, { type KeyValueItem } from '@/ds/KeyValueList.vue'
import PaymentChip from '@/ds/PaymentChip.vue'

const items: KeyValueItem[] = [
  { label: 'شماره سفارش', value: '#1042', copy: true },
  { label: 'پرداخت' },
  { label: 'سهم کیف پول', value: '۲۵۰٬۰۰۰ تومان' },
  { label: 'سهم درگاه', value: '۱٬۰۳۲٬۹۲۰ تومان' },
  { label: 'کد پیگیری درگاه', value: 'AB12-99821', ltr: true, copy: true },
]
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div style="max-width: 420px">
      <KeyValueList :items="items">
        <template #value="{ item, index }">
          <bdi v-if="index === 0" class="bx-id">{{ item.value }}</bdi>
          <PaymentChip v-else-if="index === 1" size="sm" />
          <template v-else>{{ item.value }}</template>
        </template>
      </KeyValueList>
    </div>
  </div>
</template>
