<script setup lang="ts">
// Gallery content of design-system/components/Switch/preview.html, rendered with the app's components.
import Switch from '@/ds/Switch.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col" style="max-width: 420px">
      <Switch label="پیامک «واریز شد»" description="برای هر ردیف انجام‌شده جدا ارسال می‌شود." checked />
      <Switch label="ماژول رفرال" description="قواعد پاداش هنوز تعریف نشده؛ تا آن موقع خاموش بماند." />
      <Switch label="وفاداری" disabled />
    </div>
  </div>
</template>
