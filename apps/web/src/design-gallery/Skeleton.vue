<script setup lang="ts">
// Gallery content of design-system/components/Skeleton/preview.html, rendered with the app's components.
import Skeleton from '@/ds/Skeleton.vue'
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <div class="col" style="max-width: 360px">
      <div class="row">
        <Skeleton :height="52" :width="52" :radius="14" />
        <div class="col" style="flex: 1; gap: 8px">
          <Skeleton :height="14" width="70%" />
          <Skeleton :height="12" width="40%" />
        </div>
      </div>
      <Skeleton :height="44" :radius="14" />
    </div>
  </div>
</template>
