<script setup lang="ts">
// Gallery content of design-system/components/IconButton/preview.html.
import IconButton from '@/ds/IconButton.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="row">
      <IconButton icon="cart" label="سبد خرید" :badge="2" />
      <IconButton icon="bell" label="اعلان‌ها" />
      <IconButton icon="menu" label="منو" variant="ghost" />
      <IconButton icon="copy" label="کپی آی‌دی" variant="ghost" size="sm" />
      <IconButton icon="send" label="ارسال" variant="brand" />
    </div>
  </div>
</template>
