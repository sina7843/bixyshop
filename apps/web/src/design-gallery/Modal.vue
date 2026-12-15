<script setup lang="ts">
// Gallery content of design-system/components/Modal/preview.html, rendered with the app's components.
import Button from '@/ds/Button.vue'
import Modal from '@/ds/Modal.vue'
</script>

<template>
  <div class="bx-root pv np" dir="rtl">
    <div class="bx-scrim">
      <Modal title="برگشت وجه ردیف ۲؟" icon="alert" tone="warn">
        مبلغ این ردیف به کیف پول مشتری برمی‌گردد. ردیف دیگر سفارش تغییری نمی‌کند و این ردیف دوباره برای تحویل آزاد نمی‌شود.
        <template #actions>
          <Button variant="primary">برگشت ۶۳۹٬۱۲۰ تومان</Button>
          <Button variant="ghost">انصراف</Button>
        </template>
      </Modal>
    </div>
  </div>
</template>
