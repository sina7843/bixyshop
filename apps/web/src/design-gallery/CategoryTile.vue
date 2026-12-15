<script setup lang="ts">
// Gallery content of design-system/components/CategoryTile/preview.html, rendered with the app's components.
import CategoryTile from '@/ds/CategoryTile.vue'
import { asset } from '@/lib/assets'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="cats">
      <CategoryTile :image="asset('Icons/icon-mobile-games.png')" title="بازی موبایل" meta="۲۴ بازی" />
      <CategoryTile :image="asset('Icons/icon-pc-games.png')" title="بازی کامپیوتر" meta="۱۱ بازی" />
      <CategoryTile :image="asset('Icons/icon-gift-card.png')" title="گیفت‌کارت" meta="۹ برند" />
      <CategoryTile :image="asset('Icons/icon-coins.png')" title="ارز بازی" meta="۱۸ بازی" active />
    </div>
  </div>
</template>
