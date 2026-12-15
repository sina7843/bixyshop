<script setup lang="ts">
// Gallery content of design-system/components/Tabs/preview.html, rendered with the app's components.
import { ref } from 'vue'
import Tabs from '@/ds/Tabs.vue'

// v-model instead of a fixed `active`, so the tabs can be clicked in the gallery.
const line = ref(1)
const pill = ref(0)
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col">
      <Tabs
        v-model:active="line"
        :items="[
          { label: 'همه', count: 24 },
          { label: 'در صف', count: 9 },
          { label: 'در حال انجام', count: 5 },
          { label: 'نیازمند پیگیری', count: 2 },
        ]"
      />
      <Tabs v-model:active="pill" variant="pill" :items="['معرفی', 'راهنمای اطلاعات', 'پرسش‌های پرتکرار']" />
    </div>
  </div>
</template>
