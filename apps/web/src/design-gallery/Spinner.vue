<script setup lang="ts">
// Gallery content of design-system/components/Spinner/preview.html.
import Spinner from '@/ds/Spinner.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="row">
      <Spinner :size="18" />
      <Spinner :size="28" />
      <span class="gal-spinner-note">در حال بررسی پرداخت…</span>
    </div>
  </div>
</template>

<style>
.gal-spinner-note { color: var(--fg-2); }
</style>
