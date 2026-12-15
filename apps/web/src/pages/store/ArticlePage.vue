<script setup lang="ts">
import BxPicture from '@/ds/_Picture.vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { ArticleCard, Breadcrumb, Button, Notice } from '@/ds'
import { useScreen } from '@/fixtures'
import { asset } from '@/lib/assets'
import { formatToman } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'

// API: GET /blog/articles/:articleSlug (article, linked product, related articles)
const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s4-article').default>('s4-article')

useShell(() => ({ nav: 'بلاگ', tab: false, footer: 'both', cartCount: fx.value?.cartCount ?? null }))

// D26: `?state=inline-image` shows the review state with one inline image block.
const route = useRoute()
const body = computed(() => (route.query.state === 'inline-image' ? fx.value?.inlineImageBody : fx.value?.body) ?? [])

const crumbs = computed(() => [
  { label: 'خانه', to: { name: 'home' } },
  { label: 'بلاگ', to: { name: 'blog' } },
  fx.value?.crumb ?? '',
])
</script>

<template>
  <main v-if="fx" class="article-page">
    <article class="post">
      <Breadcrumb class="post__crumbs" :items="crumbs" />
      <span class="bx-chip bx-chip--brand bx-chip--sm">{{ fx.category }}</span>
      <h1 class="post__title">{{ fx.title }}</h1>
      <p class="post__meta">{{ fx.meta }}</p>
      <!-- C7: the cover box renders only when the article has a cover. -->
      <BxPicture v-if="fx.image" class="post__image" :src="asset(fx.image)" alt="" eager />
      <template v-for="(block, i) in body" :key="i">
        <h2 v-if="block.type === 'h2'" class="post__h2">{{ block.text }}</h2>
        <figure v-else-if="block.type === 'image'" class="post__figure">
          <BxPicture class="post__figure-img" :src="asset(block.src)" :alt="block.alt" :width="block.width" :height="block.height" />
          <figcaption v-if="block.caption" class="post__caption">{{ block.caption }}</figcaption>
        </figure>
        <Notice v-else-if="block.type === 'notice'" :tone="block.tone" :title="block.title">{{ block.text }}</Notice>
        <p v-else class="post__p">{{ block.text }}</p>
      </template>
    </article>
    <aside class="side">
      <section class="product" aria-labelledby="article-product">
        <BxPicture class="product__icon" :src="asset(fx.product.icon)" alt="" />
        <div class="product__text">
          <b id="article-product" class="product__name">{{ fx.product.currency }} <span dir="auto">{{ fx.product.game }}</span></b>
          <span class="product__price">از {{ formatToman(fx.product.fromPrice) }} تومان {{ fx.product.priceNote }}</span>
        </div>
        <Button variant="primary" :block="isDesktop" :to="{ name: 'game', params: { gameSlug: fx.product.gameSlug } }">{{ fx.product.cta }}</Button>
      </section>
      <section class="related" aria-labelledby="article-related">
        <h2 id="article-related" class="related__title">مقاله‌های مرتبط</h2>
        <ArticleCard
          v-for="a in fx.related"
          :key="a.slug"
          layout="row"
          :image="asset(a.image)"
          :title="a.title"
          :excerpt="a.excerpt"
          :date="a.date"
          :to="{ name: 'article', params: { articleSlug: a.slug } }"
        />
      </section>
    </aside>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.article-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 16px 16px 32px;
}
.post {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
/* mobile board: the breadcrumb sits in <main> (gap 18px), not in the article (gap 16px) */
.post__crumbs { margin-bottom: 2px; }
.post__title { margin: 0; font-size: 24px; line-height: 38px; font-weight: 900; }
.post__meta { margin: 0; font-size: 12px; line-height: 20px; color: var(--fg-3); }
.post__image { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 20px; }
.post__p { margin: 0; font-size: 15px; line-height: 28px; }
.post__h2 { margin: 0; font-size: 18px; line-height: 30px; font-weight: 800; }
/* D26 inline image: text-column wide, cover radius, height from the image ratio; 16px around on mobile (the gap) */
.post__figure { display: flex; flex-direction: column; gap: 8px; margin: 0; }
.post__figure-img { display: block; width: 100%; height: auto; border-radius: 20px; }
.post__caption { font-size: 12px; line-height: 20px; color: var(--fg-3); text-align: start; }

.side {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}
.product {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px;
  background: var(--surface);
  border: 1.5px solid var(--brand);
  border-radius: 20px;
}
.product__icon { width: 56px; height: 56px; object-fit: contain; flex: none; }
.product__text { display: flex; flex-direction: column; gap: 2px; flex-grow: 1; min-width: 0; }
.product__name { font-size: 15px; line-height: 24px; font-weight: 800; }
.product__price { font-size: 12px; line-height: 18px; color: var(--fg-3); }

.related { display: flex; flex-direction: column; gap: 10px; }
.related__title { margin: 0; font-size: 18px; line-height: 28px; font-weight: 800; }

@media (min-width: 1200px) {
  .article-page {
    width: 100%;
    max-width: 1200px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: 32px 32px 64px;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 40px;
    align-items: flex-start;
  }
  .post { flex: 999 1 560px; max-width: 760px; gap: 18px; }
  .post__crumbs { margin-bottom: 0; }
  .post__title { font-size: 36px; line-height: 52px; }
  .post__meta { font-size: 13px; line-height: 22px; }
  .post__image { border-radius: 28px; }
  .post__figure { margin-block: 6px; } /* 18px gap + 6px = 24px above and below */
  .post__figure-img { border-radius: 28px; }
  .post__p { font-size: 16px; line-height: 30px; }
  .post__h2 { font-size: 22px; line-height: 34px; }

  .side { flex: 1 1 300px; gap: 16px; }
  .product { flex-direction: column; gap: 10px; padding: 24px; border-radius: 24px; text-align: center; }
  .product__icon { width: 88px; height: 88px; }
  .product__text { gap: 10px; flex-grow: 0; }
  .product__name { font-size: 17px; line-height: 26px; }
  .product__price { font-size: 13px; line-height: 22px; }
  .related__title { font-size: 16px; line-height: 26px; }
}
</style>
