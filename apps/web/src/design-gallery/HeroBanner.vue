<script setup lang="ts">
// Gallery content of design-system/components/HeroBanner/preview.html, rendered with the app's components.
import HeroBanner from '@/ds/HeroBanner.vue'
import { asset } from '@/lib/assets'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col">
      <div style="max-width: 380px">
        <HeroBanner
          :image="asset('Banners/hero-topup-mobile-2x1.png')"
          :image-dark="asset('Banners/hero-topup-mobile-2x1-dark.png')"
          eyebrow="پیشنهاد ویژه"
          title="یوسی پابجی با قیمت لحظه‌ای"
          cta="خرید یوسی"
        />
      </div>
      <HeroBanner
        size="desktop"
        :image="asset('Banners/hero-giftcards-desktop.png')"
        :image-dark="asset('Banners/hero-giftcards-desktop-dark.png')"
        eyebrow="گیفت‌کارت"
        title="گیفت‌کارت‌ها، آماده هدیه"
        description="کارت‌های بازی و اپ‌استور، با پرداخت امن و پیگیری سفارش."
        cta="دیدن گیفت‌کارت‌ها"
      />
    </div>
  </div>
</template>
