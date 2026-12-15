<script setup lang="ts">
// Gallery content of design-system/components/GameCard/preview.html, rendered with the app's components.
import GameCard from '@/ds/GameCard.vue'
import { asset } from '@/lib/assets'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col">
      <div class="games">
        <GameCard name="PUBG Mobile" meta="یوسی" :cover="asset('Banners/game-placeholder.png')" />
        <GameCard name="Call of Duty Mobile" meta="سی‌پی" badge="ویژه" />
        <GameCard name="Free Fire" meta="الماس" />
      </div>
      <div style="max-width: 320px">
        <GameCard layout="row" name="Clash Royale" meta="جواهر، ۶ بسته" />
      </div>
    </div>
  </div>
</template>
