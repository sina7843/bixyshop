<script setup lang="ts">
// Gallery content of design-system/components/PaymentMethod/preview.html, rendered with the app's components.
import PaymentMethod from '@/ds/PaymentMethod.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div style="max-width: 420px">
      <PaymentMethod value="mixed" :wallet-balance="250000" :total="1282920" />
    </div>
  </div>
</template>
