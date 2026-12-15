<script setup lang="ts">
// Gallery content of design-system/components/EmptyState/preview.html, rendered with the app's components.
import Button from '@/ds/Button.vue'
import EmptyState from '@/ds/EmptyState.vue'
import { asset } from '@/lib/assets'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <EmptyState
        :image="asset('States/empty-cart.png')"
        title="سبدتان خالی است"
        description="یک بازی انتخاب کنید و بسته‌اش را به سبد اضافه کنید."
      >
        <template #action><Button variant="secondary">دیدن بازی‌ها</Button></template>
      </EmptyState>
      <EmptyState
        :image="asset('States/empty-orders.png')"
        title="هنوز سفارشی ندارید"
        description="سفارش‌های پرداخت‌شده اینجا با وضعیت هر ردیف دیده می‌شوند."
        size="sm"
      />
    </div>
  </div>
</template>
