<script setup lang="ts">
// Gallery content of design-system/components/RadioGroup/preview.html, rendered with the app's components.
import RadioGroup from '@/ds/RadioGroup.vue'

const profit = [
  { value: 'fixed', label: 'مبلغ ثابت' },
  { value: 'pct', label: 'درصدی' },
  { value: 'mixed', label: 'ترکیبی', description: 'درصد روی هزینه تومانی، سپس مبلغ ثابت (فرمول پیشنهادی)' },
]
const rate = [
  { value: 'manual', label: 'دستی', description: 'مدیر نرخ را وارد می‌کند' },
  { value: 'live', label: 'زنده', description: 'اتصال به نرخ بازار (منتظر انتخاب سرویس)' },
]
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <RadioGroup name="a" label="نوع سود" value="mixed" :options="profit" />
      <RadioGroup name="b" variant="card" label="منبع نرخ" value="live" :options="rate" />
    </div>
  </div>
</template>
