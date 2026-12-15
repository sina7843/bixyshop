<script setup lang="ts">
// Gallery content of design-system/components/OrderSummary/preview.html, rendered with the app's components.
import OrderSummary from '@/ds/OrderSummary.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div style="max-width: 380px">
      <OrderSummary
        :lines="[
          { label: 'جمع ۲ ردیف', value: 1290580 },
          { label: 'کد تخفیف BIXY20', value: 20000, sign: '− ', tone: 'ok' },
        ]"
        :total="1270580"
        :split="{ wallet: 250000, gateway: 1020580 }"
      />
    </div>
  </div>
</template>
