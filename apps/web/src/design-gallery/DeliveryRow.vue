<script setup lang="ts">
// Gallery content of design-system/components/DeliveryRow/preview.html, rendered with the app's components.
import DeliveryRow from '@/ds/DeliveryRow.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <DeliveryRow
        :index="1"
        :of="2"
        pkg="325 یوسی"
        game="PUBG Mobile"
        :account="[{ label: 'آی‌دی', value: '5123456789', ltr: true }]"
        fulfillment="done"
        updated="واریز شد، ۲۸ مهر، ۱۹:۰۲"
      />
      <DeliveryRow
        :index="2"
        :of="2"
        pkg="325 یوسی"
        game="PUBG Mobile"
        :account="[{ label: 'آی‌دی', value: '5198700112', ltr: true }]"
        fulfillment="progress"
        updated="برداشته شد، ۴ دقیقه پیش"
      />
    </div>
  </div>
</template>
