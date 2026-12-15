<script setup lang="ts">
// Gallery content of design-system/components/Icon/preview.html.
import Icon from '@/ds/Icon.vue'
import { iconNames } from '@/ds/icons'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="row wrap">
      <span v-for="n in iconNames" :key="n" class="ic" :title="n"><Icon :name="n" :size="22" /></span>
    </div>
  </div>
</template>
