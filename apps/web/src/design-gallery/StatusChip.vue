<script setup lang="ts">
// Gallery content of design-system/components/StatusChip/preview.html.
import StatusChip from '@/ds/StatusChip.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="row wrap">
      <StatusChip tone="ok">پرداخت تأیید شده</StatusChip>
      <StatusChip tone="warn">در حال انجام</StatusChip>
      <StatusChip tone="err">نیازمند اصلاح</StatusChip>
      <StatusChip tone="info">احراز سطح ۱</StatusChip>
      <StatusChip tone="brand">پیشنهاد ویژه</StatusChip>
      <StatusChip tone="neutral" :icon="false">لغو شده</StatusChip>
      <StatusChip tone="ok" size="sm">کوچک</StatusChip>
    </div>
  </div>
</template>
