<!-- s4-home: صفحه اصلی (P01). Boards: stage4/Main.dc.html (mobile), stage4/HomeDesktop.dc.html (desktop). -->
<script setup lang="ts">
import BxPicture from '@/ds/_Picture.vue'
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import PageState from '@/components/PageState.vue'
import { ArticleCard, Button, CategoryTile, GameCard, HeroBanner, IconButton } from '@/ds'
import type { GamesPage } from '@bixyshop/shared'
import { useScreen } from '@/fixtures'
import { api } from '@/lib/api'
import { asset } from '@/lib/assets'
import { loadCategories } from '@/lib/catalog'
import { faDigits } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'

type Home = typeof import('@/fixtures/screens/s4-home').default & { gamesTitle?: string }

// BIXY-02: categories and games come from the catalog API. Banners, offers and articles are content screens of a
// later step (DECISIONS item 4, not approved yet), so those sections stay empty and hidden (C3) without fixtures.
const CATEGORY_ICON: Record<string, string> = {
  'mobile-games': 'Icons/icon-mobile-games.png',
  'pc-games': 'Icons/icon-pc-games.png',
  'gift-cards': 'Icons/icon-gift-card.png',
  'game-currency': 'Icons/icon-coins.png',
}
const FEATURES = [
  { image: 'Icons/icon-support.png', title: 'پشتیبانی واقعی', mobile: '', desktop: 'چت آنلاین و تیکت، همراه شماره سفارش' },
  { image: 'Icons/icon-wallet.png', title: 'کیف پول و درگاه', mobile: '', desktop: 'پرداخت از کیف پول، درگاه یا هر دو' },
  { image: 'Icons/icon-verification.png', title: 'پیگیری هر ردیف', mobile: '', desktop: 'وضعیت هر بسته و اکانت جدا' },
]
async function loadHome(): Promise<Home> {
  const [cats, page] = await Promise.all([loadCategories(), api<GamesPage>('/api/games?pageSize=8')])
  const view = (k: 'mobile' | 'desktop', allGames: string) => ({ allGames, offers: [], articles: [], features: FEATURES.map((f) => ({ image: f.image, title: f.title, text: f[k] })) })
  return {
    heading: 'بیکسی‌شاپ، خرید ارز و گیفت‌کارت بازی',
    cartCount: null as unknown as number,
    hero: { active: 0, slides: [] },
    categories: cats.map((c) => ({ slug: c.slug, image: CATEGORY_ICON[c.slug] ?? 'Icons/icon-coins.png', title: c.titleFa, meta: `${faDigits(c.gameCount)} بازی` })),
    games: page.games.map((g) => ({ slug: g.slug, name: g.nameEn, meta: g.unitName, cover: g.image ?? '' })),
    gamesTitle: 'بازی‌ها',
    mobile: view('mobile', 'همه'),
    desktop: view('desktop', 'همه بازی‌ها'),
  } as Home
}

const { data: fx, state: screen, retry } = useScreen<Home>('s4-home', { load: loadHome })

useShell(() => ({ nav: 'خانه', tab: 0, footer: 'both', cartCount: fx.value?.cartCount ?? null }))

// Mobile and desktop boards show different copy / article lists.
const view = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile) : null))
// F-IMG-02 hero carousel: a scroll-snap track (slide 1 at the right in RTL), dots and arrow keys pick a slide, an
// IntersectionObserver follows swipes. No auto-advance. Only the active slide and its neighbours get their images
// (HeroBanner paints a CSS background, so loading="lazy" has nothing to attach to); a slide keeps them once loaded.
const slides = computed(() => fx.value?.hero.slides ?? [])
const heroActive = ref(fx.value?.hero.active ?? 0)
const loaded = reactive(new Set<number>())
watch(heroActive, (i) => [i - 1, i, i + 1].forEach((k) => loaded.add(k)), { immediate: true })
const track = ref<HTMLElement | null>(null)
// At rest only the active slide is painted (one orange CTA per view); while the track scrolls all slides are.
const scrolling = ref(false)
let scrollTimer: ReturnType<typeof setTimeout> | undefined
function onHeroScroll() {
  scrolling.value = true
  clearTimeout(scrollTimer)
  scrollTimer = setTimeout(() => (scrolling.value = false), 200)
}
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
function go(i: number) {
  const n = slides.value.length
  if (!n) return
  const to = Math.min(n - 1, Math.max(0, i))
  heroActive.value = to
  track.value?.children[to]?.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'nearest', inline: 'start' })
}
function onHeroKey(e: KeyboardEvent) {
  // RTL: the next slide is to the left.
  if (e.key === 'ArrowLeft') go(heroActive.value + 1)
  else if (e.key === 'ArrowRight') go(heroActive.value - 1)
  else return
  e.preventDefault()
}
let io: IntersectionObserver | undefined
watch(track, (el) => {
  io?.disconnect()
  if (!el || typeof IntersectionObserver === 'undefined') return
  io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) if (en.isIntersecting) heroActive.value = Number((en.target as HTMLElement).dataset.i)
    },
    { root: el, threshold: 0.6 },
  )
  for (const c of el.children) io.observe(c)
})
onBeforeUnmount(() => {
  io?.disconnect()
  clearTimeout(scrollTimer)
})
const slideImage = (s: (typeof slides.value)[number], i: number, dark: boolean) =>
  loaded.has(i) ? asset(isDesktop.value ? (dark ? s.images.desktopDark : s.images.desktop) : dark ? s.images.mobileDark : s.images.mobile) : undefined

const game = (gameSlug: string) => ({ name: 'game', params: { gameSlug } })
const article = (articleSlug: string) => ({ name: 'article', params: { articleSlug } })
</script>

<template>
  <main v-if="fx && view" class="home">
    <h1 class="bx-sr">{{ fx.heading }}</h1>
    <div
      v-if="slides.length"
      ref="track"
      :class="['hero-track', { 'is-scrolling': scrolling }]"
      role="region"
      aria-roledescription="carousel"
      aria-label="بنرها"
      tabindex="0"
      @keydown="onHeroKey"
      @scroll.passive="onHeroScroll"
    >
      <div
        v-for="(s, i) in slides"
        :key="i"
        class="hero-slide"
        role="group"
        aria-roledescription="slide"
        :aria-label="`${faDigits(i + 1)} از ${faDigits(slides.length)}`"
        :data-i="i"
        :inert="i !== heroActive"
      >
        <HeroBanner
          :active="heroActive"
          :size="isDesktop ? 'desktop' : 'mobile'"
          :image="slideImage(s, i, false)"
          :image-dark="slideImage(s, i, true)"
          :eyebrow="s.eyebrow"
          :title="s.title"
          :description="isDesktop ? s.description : undefined"
          :cta="s.cta"
          :dots="slides.length"
          :to="game(s.gameSlug)"
          @update:active="go"
        />
      </div>
    </div>

    <section class="sec">
      <h2 class="sec__title">دسته‌ها</h2>
      <div class="cats">
        <CategoryTile v-for="c in fx.categories" :key="c.title" :image="asset(c.image)" :title="c.title" :meta="c.meta" :to="{ name: 'games', query: { category: c.slug } }" />
      </div>
    </section>

    <section v-if="fx.games.length" class="sec">
      <div class="sec__head">
        <h2 class="sec__title">{{ fx.gamesTitle ?? 'پرفروش‌ها' }}</h2>
        <RouterLink :to="{ name: 'games' }" class="sec__more">{{ view.allGames }}</RouterLink>
      </div>
      <div class="games">
        <GameCard v-for="g in fx.games" :key="g.slug" :name="g.name" :meta="g.meta" :cover="asset(g.cover)" :to="game(g.slug)" />
      </div>
    </section>

    <!-- C3: no orphan headings: a section renders only with items. -->
    <section v-if="view.offers.length" id="offers" class="sec">
      <h2 class="sec__title">پیشنهاد ویژه</h2>
      <div class="offers">
        <div v-for="o in view.offers" :key="o.title" class="offer">
          <BxPicture :src="asset(o.image)" alt="" class="offer__img" />
          <div class="offer__text">
            <!-- a label, not a status (DS-03 icons are for statuses) -->
            <span class="bx-chip bx-chip--brand bx-chip--sm">{{ o.chip }}</span>
            <b class="offer__title" dir="auto">{{ o.title }}</b>
            <span v-if="o.text" class="offer__desc">{{ o.text }}</span>
            <Button v-if="isDesktop" variant="secondary" size="sm" icon-end="chevron-left" :to="game(o.gameSlug)">دیدن پیشنهاد</Button>
          </div>
          <IconButton v-if="!isDesktop" icon="chevron-left" label="دیدن پیشنهاد" :to="game(o.gameSlug)" />
        </div>
      </div>
    </section>

    <section class="feats" aria-label="مزیت‌ها">
      <div v-for="f in view.features" :key="f.title" class="feat">
        <BxPicture :src="asset(f.image)" alt="" class="feat__img" />
        <div class="feat__text">
          <b class="feat__title">{{ f.title }}</b>
          <span v-if="f.text" class="feat__desc">{{ f.text }}</span>
        </div>
      </div>
    </section>

    <section v-if="view.articles.length" class="sec">
      <div class="sec__head">
        <h2 class="sec__title">از بلاگ</h2>
        <RouterLink :to="{ name: 'blog' }" class="sec__more">همه مقاله‌ها</RouterLink>
      </div>
      <div class="articles">
        <ArticleCard
          v-for="a in view.articles"
          :key="a.slug"
          :layout="isDesktop ? 'card' : 'row'"
          :image="asset(a.image)"
          :title="a.title"
          :excerpt="a.excerpt"
          :date="a.date"
          :read-time="a.readTime || undefined"
          :to="article(a.slug)"
        />
      </div>
    </section>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.hero-track {
  display: flex;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
  border-radius: var(--radius-xl);
}
.hero-track::-webkit-scrollbar { display: none; }
.hero-slide { flex: 0 0 100%; min-width: 0; scroll-snap-align: start; }
.hero-track:not(.is-scrolling) .hero-slide[inert] { visibility: hidden; }
.home {
  display: flex;
  flex-direction: column;
  gap: 28px;
  padding: var(--space-4, 16px) var(--space-4, 16px) 32px;
}
.sec {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.sec__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.sec__title {
  margin: 0;
  font-size: 18px;
  line-height: 28px;
  font-weight: 800;
}
.sec__more {
  font-size: 13px;
  font-weight: 700;
  color: var(--brand-fg);
  text-decoration: none;
  /* 44px hit area on mobile without moving the board's layout */
  display: inline-block;
  padding: 10px;
  margin: -10px;
}
.cats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.games {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.offers {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.offer {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.offer__img {
  width: 88px;
  height: 88px;
  border-radius: 16px;
  object-fit: cover;
  flex: none;
}
.offer__text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex-grow: 1;
}
.offer__title {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.offer__desc {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}
.feats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.feat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 6px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  text-align: center;
}
.feat__img {
  width: 44px;
  height: 44px;
  object-fit: contain;
}
.feat__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.feat__title {
  font-size: 12.5px;
  line-height: 20px;
  font-weight: 800;
}
.feat__desc {
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.articles {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

@media (min-width: 1200px) {
  .home {
    width: 100%;
    max-width: 1200px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: 24px 32px 64px;
    gap: 40px;
  }
  .sec {
    gap: 14px;
  }
  .sec__title {
    font-size: 22px;
    line-height: 34px;
  }
  .sec__more {
    font-size: 14px;
  }
  .cats,
  .games {
    gap: 16px;
  }
  .games {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
  .offers {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .offer {
    gap: 18px;
    padding: 18px;
    border-radius: 24px;
  }
  .offer__img {
    width: 132px;
    height: 132px;
    border-radius: 20px;
  }
  .offer__text {
    gap: 8px;
    align-items: flex-start;
    flex-grow: 0;
  }
  .offer__title {
    font-size: 18px;
    line-height: 28px;
  }
  .offer__desc {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }
  .feats {
    gap: 16px;
  }
  .feat {
    flex-direction: row;
    gap: 14px;
    padding: 18px;
    border-radius: 20px;
    text-align: start;
  }
  .feat__img {
    width: 64px;
    height: 64px;
    flex: none;
  }
  .feat__title {
    font-size: 15px;
    line-height: 24px;
  }
  .articles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    align-items: start;
  }
}
</style>
