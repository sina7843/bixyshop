<script setup lang="ts">
// Gallery content of design-system/components/ProgressSteps/preview.html, rendered with the app's components.
import ProgressSteps, { type ProgressStep } from '@/ds/ProgressSteps.vue'

const verify: ProgressStep[] = [
  { title: 'تأیید شماره موبایل', state: 'done', note: 'انجام شد' },
  { title: 'اطلاعات هویتی', state: 'done' },
  { title: 'بررسی', state: 'waiting', note: 'در انتظار بررسی سیستمی' },
  { title: 'نتیجه', state: 'todo' },
]
const checkout: ProgressStep[] = [
  { title: 'سبد', state: 'done' },
  { title: 'ورود', state: 'done' },
  { title: 'احراز', state: 'current' },
  { title: 'پرداخت', state: 'todo' },
]
const failed: ProgressStep[] = [
  { title: 'مدارک', state: 'error', note: 'تصویر خوانا نیست؛ دوباره بفرستید' },
  { title: 'بررسی', state: 'todo' },
]
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <ProgressSteps :steps="verify" />
      <div class="col">
        <ProgressSteps compact :steps="checkout" />
        <ProgressSteps :steps="failed" />
      </div>
    </div>
  </div>
</template>
