<script setup lang="ts">
// Gallery content of design-system/components/OtpInput/preview.html, rendered with the app's components.
import OtpInput from '@/ds/OtpInput.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col">
      <OtpInput :length="5" value="482" />
      <OtpInput :length="5" value="48215" error />
    </div>
  </div>
</template>
