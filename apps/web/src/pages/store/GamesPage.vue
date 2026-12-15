<script setup lang="ts">
// S-03: games directory. Category tabs come from the catalog; `?category=<slug>` preselects one and the
// tab keeps the URL linkable. Data: the catalog API (BIXY-02), the sample catalog under ?fixture=design.
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import NoResults from '@/components/NoResults.vue'
import PageState from '@/components/PageState.vue'
import { Breadcrumb, EmptyState, GameCard, Tabs } from '@/ds'
import { asset } from '@/lib/assets'
import { useCatalog } from '@/lib/catalog'
import { useShell } from '@/lib/shell'

const route = useRoute()
const router = useRouter()
const { data: catalog, state, retry } = useCatalog()

const categories = computed(() => catalog.value?.categories ?? [])
const tabIndex = computed({
  get: () => 1 + categories.value.findIndex((c) => c.slug === route.query.category),
  set: (i: number) => void router.replace({ query: { ...route.query, category: categories.value[i - 1]?.slug } }),
})
const games = computed(() => {
  const cat = categories.value[tabIndex.value - 1]?.slug
  return (catalog.value?.games ?? []).filter((g) => !cat || g.categories.includes(cat))
})

useShell(() => ({ nav: route.query.category === 'gift-cards' ? 'گیفت‌کارت' : 'بازی‌ها', tab: 1, footer: 'both' }))
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: S-03 -->
  <main v-if="catalog" class="games-dir">
    <Breadcrumb :items="[{ label: 'خانه', to: '/' }, 'بازی‌ها']" />
    <h1 class="games-dir__title">همه بازی‌ها</h1>
    <Tabs v-if="categories.length" v-model:active="tabIndex" :items="['همه', ...categories.map((c) => c.title)]" />
    <div v-if="games.length" class="games-dir__grid">
      <GameCard v-for="g in games" :key="g.slug" :name="g.name" :meta="g.meta" :cover="asset(g.cover ?? '')" :to="{ name: 'game', params: { gameSlug: g.slug } }" />
    </div>
    <NoResults v-else-if="tabIndex" @clear="tabIndex = 0" />
    <EmptyState v-else title="هنوز موردی ثبت نشده" />
  </main>
  <PageState v-else :state="state" :empty="{ title: 'هنوز بازی‌ای منتشر نشده' }" @retry="retry" />
</template>

<style scoped>
.games-dir { display: flex; flex-direction: column; gap: var(--space-4); width: 100%; max-width: 1200px; box-sizing: border-box; margin: 0 auto; padding: var(--space-4) var(--space-4) 32px; }
.games-dir__title { margin: 0; font-size: 22px; line-height: 34px; font-weight: 800; }
.games-dir__grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
@media (min-width: 768px) { .games-dir__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; } }
@media (min-width: 1200px) { .games-dir { padding: 24px 32px 64px; } .games-dir__grid { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
</style>
