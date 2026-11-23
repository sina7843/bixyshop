<script setup lang="ts">
// Placeholder of a screen that has no data yet: while loading, and (until the API stages land)
// whenever design fixtures are switched off. Uses the DS Skeleton, as the design system prescribes.
import Skeleton from '@/ds/Skeleton.vue'
</script>

<template>
  <main class="scr-pending" aria-busy="true">
    <h1 class="bx-sr">در حال بارگذاری</h1>
    <Skeleton width="45%" :height="32" />
    <Skeleton :height="120" :radius="20" />
    <Skeleton :height="120" :radius="20" />
    <Skeleton width="70%" :height="20" />
  </main>
</template>

<style scoped>
.scr-pending {
  /* basis 0 so it also fits beside the sidebar in the admin row layout */
  flex: 1 1 0%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: var(--content-max);
  margin: 0 auto;
  padding: var(--space-4);
  box-sizing: border-box;
}
</style>
