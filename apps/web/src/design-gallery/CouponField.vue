<script setup lang="ts">
// Gallery content of design-system/components/CouponField/preview.html, rendered with the app's components.
import CouponField from '@/ds/CouponField.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col" style="max-width: 420px">
      <CouponField />
      <CouponField value="BIXY20" state="applied" message="۲۰٬۰۰۰ تومان از جمع سبد کم شد." />
      <CouponField value="OLD10" state="error" message="این کد منقضی شده است." />
    </div>
  </div>
</template>
