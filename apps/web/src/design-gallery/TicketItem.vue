<script setup lang="ts">
// Gallery content of design-system/components/TicketItem/preview.html, rendered with the app's components.
import TicketItem from '@/ds/TicketItem.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col" style="max-width: 460px">
      <TicketItem subject="اصلاح آی‌دی ردیف ۲" order-ref="#1042" status="answered" updated="۵ دقیقه پیش" unread />
      <TicketItem subject="سؤال درباره احراز سطح ۲" status="waiting" updated="دیروز" />
      <TicketItem subject="شارژ کیف پول" order-ref="#1031" status="closed" updated="۲۰ مهر" />
    </div>
  </div>
</template>
