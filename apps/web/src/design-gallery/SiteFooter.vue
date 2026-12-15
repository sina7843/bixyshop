<script setup lang="ts">
// Gallery content of design-system/components/SiteFooter/preview.html, rendered with the app's components.
import SiteFooter from '@/ds/SiteFooter.vue'
import { asset } from '@/lib/assets'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <SiteFooter :logo-src="asset('Logos/bixy-fa-horizontal.svg')" :logo-src-dark="asset('Logos/bixy-fa-horizontal-on-dark.svg')" />
  </div>
</template>
