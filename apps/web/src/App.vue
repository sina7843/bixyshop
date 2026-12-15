<script setup lang="ts">
import Toast from '@/ds/Toast.vue'
import { toastState } from '@/lib/toast'
</script>

<template>
  <RouterView />
  <div class="app-toast" aria-live="polite">
    <Toast v-if="toastState" :key="toastState.id" :tone="toastState.tone">{{ toastState.text }}</Toast>
  </div>
</template>

<style>
.app-toast { position: fixed; inset-inline: var(--space-4); bottom: calc(var(--tabbar-h, 72px) + var(--space-4)); z-index: 60; display: flex; justify-content: center; pointer-events: none; }
.app-toast > * { pointer-events: auto; }
</style>
