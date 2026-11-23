<script setup lang="ts">
// Gallery content of design-system/components/Pagination/preview.html, rendered with the app's components.
import { ref } from 'vue'
import Pagination from '@/ds/Pagination.vue'

const page = ref(3)
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <Pagination v-model:page="page" :pages="12" />
  </div>
</template>
