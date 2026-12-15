<script setup lang="ts">
// Design QA gallery: /__design/components/:name?theme=light|dark renders the same content as
// design-system/components/<Name>/preview.html with the app's own components (900px canvas, set by the QA viewport).
import { computed, defineAsyncComponent, watchEffect, type Component } from 'vue'
import { useRoute } from 'vue-router'

const previews = import.meta.glob<{ default: Component }>('@/design-gallery/*.vue')
const route = useRoute()

const preview = computed(() => {
  const key = Object.keys(previews).find((k) => k.endsWith(`/${String(route.params.name)}.vue`))
  return key ? defineAsyncComponent(previews[key]) : null
})

watchEffect(() => {
  const t = route.query.theme
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t
})
</script>

<template>
  <component :is="preview" v-if="preview" />
  <p v-else class="bx-root pv" dir="rtl">این کامپوننت در گالری نیست: <bdi class="bx-id">{{ route.params.name }}</bdi></p>
</template>

<!-- Helper classes shared by every preview.html of the design system (copied verbatim). -->
<style>
.pv{padding:16px;display:flex;flex-direction:column;gap:12px}
.pv.np{padding:0}
.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.col{display:flex;flex-direction:column;gap:12px;min-width:0}
.wrap{flex-wrap:wrap}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:16px;align-items:start}
.cats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;max-width:420px}
.games{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;max-width:380px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}
.chat{display:flex;flex-direction:column;gap:8px;max-width:440px}
.phone-end{max-width:380px;border:1px solid var(--line);border-top:0;border-radius:0 0 28px 28px;overflow:hidden;background:var(--bg);display:flex;flex-direction:column}
.phone-end__content{display:flex;flex-direction:column;gap:8px;padding:16px;min-height:96px}
.phone-end__content small{color:var(--fg-3);font-size:11px}
.specs{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.spec{display:flex;flex-direction:column;gap:6px;padding:12px 14px;background:var(--surface);border:1px solid var(--line);border-radius:16px;min-width:0}
.spec small{font-size:11px;color:var(--fg-3);font-weight:700}
.ic{width:40px;height:40px;display:grid;place-items:center;border-radius:12px;background:var(--surface);border:1px solid var(--line);color:var(--fg)}
</style>
