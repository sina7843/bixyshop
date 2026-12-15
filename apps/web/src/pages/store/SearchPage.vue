<script setup lang="ts">
// S-02: linkable search results (/search?q=…). Same panel as the header search.
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SearchPanel from '@/components/SearchPanel.vue'
import { useShell } from '@/lib/shell'

useShell({ nav: null, tab: -1, footer: 'desktop' })
const route = useRoute()
const router = useRouter()
const q = ref(typeof route.query.q === 'string' ? route.query.q : '')
watch(() => route.query.q, (v) => (q.value = typeof v === 'string' ? v : ''))
// Typing keeps the URL shareable without adding history entries.
watch(q, (v) => router.replace({ query: v.trim() ? { q: v } : {} }))
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: S-02 -->
  <main class="searchpage">
    <h1 class="searchpage__title">جست‌وجو</h1>
    <SearchPanel v-model:q="q" />
  </main>
</template>

<style scoped>
.searchpage { display: flex; flex-direction: column; gap: var(--space-4); width: 100%; max-width: 720px; box-sizing: border-box; margin: 0 auto; padding: var(--space-4) var(--space-4) 32px; }
.searchpage__title { margin: 0; font-size: 22px; line-height: 34px; font-weight: 800; }
</style>
