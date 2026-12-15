<script setup lang="ts">
// Gallery content of design-system/components/Button/preview.html, rendered with the app's components.
import Button from '@/ds/Button.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col">
      <div class="row">
        <Button variant="primary" icon="plus">افزودن به سبد</Button>
        <Button variant="secondary">افزودن اکانت دیگر</Button>
        <Button variant="ghost">انصراف</Button>
        <Button variant="danger" icon="trash">حذف</Button>
      </div>
      <div class="row">
        <Button variant="primary" size="lg" icon="lock">پرداخت</Button>
        <Button variant="primary" loading>در حال ثبت</Button>
        <Button variant="brand" size="sm">شروع احراز</Button>
        <Button disabled disabled-reason="اول بسته را انتخاب کنید">افزودن به سبد</Button>
      </div>
    </div>
  </div>
</template>
