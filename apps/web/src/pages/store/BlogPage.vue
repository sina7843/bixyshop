<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import PageState from '@/components/PageState.vue'
import { ArticleCard, Button, Pagination, Tabs } from '@/ds'
import { useScreen } from '@/fixtures'
import { asset } from '@/lib/assets'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s4-blog').default>('s4-blog')

useShell(() => ({ nav: 'بلاگ', tab: -1, footer: 'both', cartCount: fx.value?.cartCount ?? null }))

const cat = ref(0)
const page = ref(1)
watchEffect(() => {
  if (!fx.value) return
  cat.value = fx.value.activeCat
  page.value = fx.value.page
})
// API: GET articles?category=&page= — the category and page only switch local state until the list is served.

const articles = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile).articles : []))
const link = (slug: string) => ({ name: 'article', params: { articleSlug: slug } })
</script>

<template>
  <main v-if="fx" class="blog">
    <div class="blog__head">
      <div class="blog__title">
        <h1>{{ fx.title }}</h1>
        <p>{{ fx.lead }}</p>
      </div>
      <Tabs v-model:active="cat" variant="pill" :items="fx.cats" />
    </div>

    <div v-if="isDesktop" class="blog__grid">
      <ArticleCard v-for="a in articles" :key="a.slug" :image="asset(a.image)" :title="a.title" :excerpt="a.excerpt" :date="a.date" :read-time="a.readTime" :to="link(a.slug)" />
    </div>
    <template v-else>
      <ArticleCard v-for="a in articles.slice(0, 1)" :key="a.slug" :image="asset(a.image)" :title="a.title" :excerpt="a.excerpt" :date="a.date" :read-time="a.readTime" :to="link(a.slug)" />
      <div class="blog__rows">
        <ArticleCard v-for="a in articles.slice(1)" :key="a.slug" layout="row" :image="asset(a.image)" :title="a.title" :excerpt="a.excerpt" :date="a.date" :read-time="a.readTime" :to="link(a.slug)" />
      </div>
    </template>

    <div class="blog__pages">
      <!-- DS-07: mobile appends the next page (API: GET articles?page=page+1) -->
      <Pagination v-if="isDesktop" v-model:page="page" :pages="fx.pages" />
      <Button v-else-if="page < fx.pages" variant="secondary" @click="notConnected('BlogPage:more')">نمایش بیشتر</Button>
    </div>
  </main>
  <PageState v-else :state="screen" :empty="{ title: 'هنوز مطلبی منتشر نشده' }" @retry="retry" />
</template>

<style scoped>
.blog {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: var(--space-4) var(--space-4) var(--space-8);
}
.blog__head {
  display: contents;
}
.blog__title {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
h1 {
  margin: 0;
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.blog__title p {
  margin: 0;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.blog__rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.blog__pages {
  display: flex;
  justify-content: center;
}

@media (min-width: 1200px) {
  .blog {
    width: 100%;
    max-width: 1200px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: var(--space-8) var(--space-8) 64px;
    gap: 28px;
  }
  .blog__head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-4);
    flex-wrap: wrap;
  }
  h1 {
    font-size: 28px;
    line-height: 42px;
  }
  .blog__title p {
    font-size: 14px;
    line-height: 24px;
  }
  .blog__grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-5);
    align-items: start;
  }
}
</style>
