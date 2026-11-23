<script setup lang="ts">
// Gallery content of design-system/components/BuyBar/preview.html, rendered with the app's components.
import BuyBar from '@/ds/BuyBar.vue'
import Skeleton from '@/ds/Skeleton.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <div class="phone-end">
        <div class="phone-end__content">
          <small>… انتهای صفحه بازی</small>
          <Skeleton :height="12" width="70%" />
          <Skeleton :height="12" width="45%" />
        </div>
        <BuyBar :amount="639120" />
      </div>
      <div class="phone-end">
        <div class="phone-end__content">
          <small>… انتهای سبد خرید</small>
          <Skeleton :height="12" width="60%" />
          <Skeleton :height="12" width="35%" />
        </div>
        <BuyBar label="جمع سبد (۲ ردیف)" :amount="1278240" action="ادامه و پرداخت" icon="lock" note="قیمت ۱۲٬۳۴۰ تومان تغییر کرد" />
      </div>
    </div>
  </div>
</template>
