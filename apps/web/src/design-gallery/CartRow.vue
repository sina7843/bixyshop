<script setup lang="ts">
// Gallery content of design-system/components/CartRow/preview.html, rendered with the app's components.
import CartRow from '@/ds/CartRow.vue'
import { asset } from '@/lib/assets'

const cover = asset('Banners/game-placeholder.png')
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col" style="max-width: 460px">
      <CartRow game="PUBG Mobile" pkg="325 یوسی" :fields="[{ label: 'آی‌دی', value: '5123456789', ltr: true }]" :price="639120" :cover="cover" />
      <CartRow
        game="PUBG Mobile"
        pkg="325 یوسی"
        :fields="[{ label: 'آی‌دی', value: '5198700112', ltr: true }]"
        :price="651460"
        :old-price="639120"
        price-changed
        :cover="cover"
      />
      <CartRow
        game="Call of Duty Mobile"
        pkg="880 سی‌پی"
        :fields="[
          { label: 'ایمیل اکانت', value: 'player@mail.com', ltr: true },
          { label: 'روش ورود', value: 'Activision' },
        ]"
        :price="984500"
        error="ایمیل اکانت را کامل کنید."
      />
    </div>
  </div>
</template>
