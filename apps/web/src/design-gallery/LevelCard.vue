<script setup lang="ts">
// Gallery content of design-system/components/LevelCard/preview.html, rendered with the app's components.
import Button from '@/ds/Button.vue'
import LevelCard, { type LevelStep } from '@/ds/LevelCard.vue'

const steps: LevelStep[] = [
  { title: 'تأیید شماره موبایل', state: 'done' },
  { title: 'اطلاعات هویتی', state: 'current', note: 'منتظر تأیید نوع فیلدها از تیم فنی' },
  { title: 'بررسی', state: 'todo' },
]
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div style="max-width: 440px">
      <LevelCard
        current="سطح ۱"
        required="سطح ۲"
        reason="جمع این خرید ۱٬۲۸۲٬۹۲۰ تومان است و از حد ۱٬۰۰۰٬۰۰۰ تومانی سطح ۱ بیشتر است (حد نمونه). سبد شما حفظ می‌شود."
        :steps="steps"
      >
        <template #action>
          <Button variant="brand" icon="shield">شروع احراز</Button>
          <Button variant="ghost">بازگشت به سبد</Button>
        </template>
      </LevelCard>
    </div>
  </div>
</template>
