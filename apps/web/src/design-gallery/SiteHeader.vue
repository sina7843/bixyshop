<script setup lang="ts">
// Gallery content of design-system/components/SiteHeader/preview.html, rendered with the app's components.
import SiteHeader from '@/ds/SiteHeader.vue'
import { asset } from '@/lib/assets'

const logo = asset('Logos/bixy-fa-horizontal.svg')
const logoDark = asset('Logos/bixy-fa-horizontal-on-dark.svg')
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col">
      <SiteHeader :logo-src="logo" :logo-src-dark="logoDark" :cart-count="2" />
      <SiteHeader
        layout="desktop"
        :logo-src="logo"
        :logo-src-dark="logoDark"
        :cart-count="2"
        :links="['خانه', 'بازی‌ها', 'گیفت‌کارت', 'بلاگ', 'تماس با ما']"
        active="بازی‌ها"
      />
    </div>
  </div>
</template>
