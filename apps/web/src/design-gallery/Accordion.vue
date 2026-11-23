<script setup lang="ts">
// Gallery content of design-system/components/Accordion/preview.html, rendered with the app's components.
import Accordion from '@/ds/Accordion.vue'

const items = [
  { q: 'آی‌دی بازی را از کجا پیدا کنم؟', a: 'در بازی به پروفایل بروید و عدد زیر نام را کپی کنید. فقط ارقام را وارد کنید.' },
  { q: 'اگر آی‌دی را اشتباه وارد کنم چه می‌شود؟', a: 'بعد از ثبت سفارش، ویرایش مستقیم ممکن نیست. فوراً از پشتیبانی درخواست اصلاح بدهید.' },
  { q: 'چند بسته را برای چند اکانت می‌شود خرید؟', a: 'بله. هر بسته برای هر اکانت یک ردیف جدا در سبد است و همه با یک پرداخت ثبت می‌شوند.' },
]
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div style="max-width: 520px">
      <!-- open=0 is the default; not passed so the model stays local and the gallery is clickable -->
      <Accordion :items="items" />
    </div>
  </div>
</template>
