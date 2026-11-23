<script setup lang="ts">
// Gallery content of design-system/components/OrderCard/preview.html, rendered with the app's components.
import OrderCard from '@/ds/OrderCard.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <OrderCard id="1042" date="۲۸ مهر، ۱۸:۴۰" :total="1282920" payment="confirmed" :done="1" :rows="2" :items="['325 یوسی × ۲ اکانت']" />
      <OrderCard id="1038" date="۲۵ مهر" :total="412700" payment="confirmed" :done="1" :rows="1" :items="['520 الماس Free Fire']" />
    </div>
  </div>
</template>
