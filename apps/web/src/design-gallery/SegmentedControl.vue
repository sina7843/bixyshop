<script setup lang="ts">
// Gallery content of design-system/components/SegmentedControl/preview.html, rendered with the app's components.
import SegmentedControl from '@/ds/SegmentedControl.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col" style="max-width: 380px">
      <SegmentedControl label="نوع خدمت" :options="['یوسی', 'رویال پس', 'اشتراک']" />
      <SegmentedControl size="sm" :options="['روزانه', 'هفتگی', 'ماهانه']" value="هفتگی" />
    </div>
  </div>
</template>
