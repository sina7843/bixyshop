<script setup lang="ts">
// Gallery content of design-system/components/PackagePicker/preview.html, rendered with the app's components.
import PackagePicker, { type Package } from '@/ds/PackagePicker.vue'

const tiles: Package[] = [
  { id: 'a', amount: '60', price: 128470 },
  { id: 'b', amount: '325', price: 639120 },
  { id: 'c', amount: '660', price: 1274800, old: 1342000, discount: '۵٪ تخفیف' },
  { id: 'd', amount: '1800', price: 3381500, old: 3559000, discount: '۵٪', note: 'ورود به اکانت' },
  { id: 'e', amount: '3850', price: 6984200 },
  { id: 'f', amount: '8100', price: 14127900, disabled: true },
]
const list: Package[] = [
  { id: 'a', amount: '60', price: 128470 },
  { id: 'b', amount: '325', price: 639120 },
  { id: 'c', amount: '660', price: 1274800, discount: '۵٪' },
  { id: 'd', amount: '1800', price: 3381500, old: 3559000, discount: '۵٪', note: 'ورود به اکانت' },
  { id: 'e', amount: '3850', price: 6984200, note: 'ورود به اکانت' },
]
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <PackagePicker unit="یوسی" selected="b" :packages="tiles" />
      <PackagePicker layout="list" unit="یوسی" selected="b" :packages="list" />
    </div>
  </div>
</template>
