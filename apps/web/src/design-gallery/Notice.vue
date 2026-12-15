<script setup lang="ts">
// Gallery content of design-system/components/Notice/preview.html, rendered with the app's components.
import Button from '@/ds/Button.vue'
import Notice from '@/ds/Notice.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col">
      <Notice tone="warn" title="قیمت سبد به‌روز شد">
        نرخ دلار تغییر کرد و جمع سبد ۱۲٬۳۴۰ تومان بیشتر شد. پیش از پرداخت، مبلغ جدید را ببینید.
        <template #action><Button size="sm" variant="secondary">دیدن تغییرها</Button></template>
      </Notice>
      <Notice tone="info" title="برای این خرید احراز سطح ۲ لازم است">جمع سبد از حد سطح فعلی شما بیشتر است. سبدتان حفظ می‌شود.</Notice>
      <Notice tone="err" title="سرویس احراز موقتاً پاسخ نمی‌دهد">این خطا به معنی رد هویت شما نیست. چند دقیقه دیگر دوباره امتحان کنید.</Notice>
      <Notice tone="ok" @close="() => {}">کد تخفیف اعمال شد.</Notice>
    </div>
  </div>
</template>
