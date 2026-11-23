<script setup lang="ts">
// Gallery content of design-system/components/ArticleCard/preview.html, rendered with the app's components.
import ArticleCard from '@/ds/ArticleCard.vue'
import { asset } from '@/lib/assets'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="grid2">
      <ArticleCard
        :image="asset('Articles/article-offer-wide.png')"
        title="آی‌دی پابجی را از کجا پیدا کنیم؟"
        excerpt="آی‌دی عددی بازی را از پروفایل داخل بازی کپی کنید؛ نام کاربری کافی نیست."
        date="۲۰ مهر"
        read-time="۳ دقیقه"
      />
      <div class="col">
        <ArticleCard
          layout="row"
          :image="asset('Articles/article-topup-square.png')"
          title="فرق رویال پس و یوسی"
          excerpt="کدام برای خرید ماهانه به‌صرفه‌تر است؟"
          date="۱۸ مهر"
        />
        <ArticleCard
          layout="row"
          :image="asset('Articles/article-giftcards-square.png')"
          title="گیفت‌کارت مناسب منطقه اکانت"
          excerpt="منطقه کارت باید با منطقه اکانت یکی باشد."
          date="۱۲ مهر"
        />
      </div>
    </div>
  </div>
</template>
