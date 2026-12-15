<script setup lang="ts">
// Gallery content of design-system/components/PriceTag/preview.html, rendered with the app's components.
import PriceTag from '@/ds/PriceTag.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="specs">
      <div class="spec">
        <small>عادی</small>
        <PriceTag :amount="639120" />
      </div>
      <div class="spec">
        <small>با تخفیف</small>
        <PriceTag :amount="1274800" :old="1342000" />
      </div>
      <div class="spec">
        <small>جمع نهایی</small>
        <PriceTag :amount="1278240" size="lg" />
      </div>
      <div class="spec">
        <small>انتخاب‌شده</small>
        <PriceTag :amount="639120" tone="brand" />
      </div>
    </div>
  </div>
</template>
