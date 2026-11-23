<script setup lang="ts">
// Gallery content of design-system/components/StatCard/preview.html, rendered with the app's components.
import StatCard from '@/ds/StatCard.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="stats">
      <StatCard icon="layers" label="در صف" value="۹" hint="۳ ردیف بدون مسئول بیش از ۱۰ دقیقه" />
      <StatCard icon="clock" tone="warn" label="در حال انجام" value="۵" />
      <StatCard icon="shield" tone="ok" label="احراز در انتظار" value="۳" />
    </div>
  </div>
</template>
