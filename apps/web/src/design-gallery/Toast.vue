<script setup lang="ts">
// Gallery content of design-system/components/Toast/preview.html, rendered with the app's components.
import Toast from '@/ds/Toast.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="row wrap">
      <Toast tone="ok">به سبد اضافه شد</Toast>
      <Toast tone="err">
        برداشتن ناموفق بود
        <template #action><button class="bx-btn">دوباره</button></template>
      </Toast>
    </div>
  </div>
</template>
