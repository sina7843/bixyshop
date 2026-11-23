<script setup lang="ts">
// Gallery content of design-system/components/Checkbox/preview.html, rendered with the app's components.
import Checkbox from '@/ds/Checkbox.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col">
      <Checkbox label="قوانین خرید را خوانده‌ام" checked />
      <Checkbox label="اعمال کد روی بسته تخفیف‌دار" description="اگر خاموش باشد، کد روی بسته‌ای که خودش تخفیف دارد اعمال نمی‌شود." />
      <Checkbox label="همه ردیف‌ها" indeterminate />
      <Checkbox label="گزینه غیرفعال" disabled />
    </div>
  </div>
</template>
