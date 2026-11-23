<script setup lang="ts">
// Gallery content of design-system/components/TextField/preview.html, rendered with the app's components.
import TextField from '@/ds/TextField.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <TextField label="آی‌دی بازی برای همین بسته" value="5123456789" dir="ltr" success="۱۰ رقم، درست است" required />
      <TextField label="نام کاربری داخل بازی" value="Twelve" dir="ltr" error="نام کاربری باید دست‌کم ۸ حرف باشد." />
      <TextField label="شماره موبایل" value="0912 345 6789" dir="ltr" read-only locked-reason="شماره موبایل حساب قابل تغییر نیست." />
      <TextField label="توضیح برای پشتیبانی" placeholder="مثلاً: آی‌دی را اشتباه وارد کرده‌ام" help="شماره سفارش خودکار ضمیمه می‌شود." multiline :rows="2" />
    </div>
  </div>
</template>
