<script setup lang="ts">
import BxPicture from '@/ds/_Picture.vue'
// s2-game: game page (P02). Mobile board: stage2/Main.dc.html, desktop board: stage2/GameDesktop.dc.html.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import LoginFields from '@/components/LoginFields.vue'
import PageState from '@/components/PageState.vue'
import { Accordion, Breadcrumb, Button, BuyBar, Notice, PackagePicker, ProgressSteps, RadioGroup, SegmentedControl, StatusChip, Tabs, TextField } from '@/ds'
import type { Tone } from '@/ds/StatusChip.vue'
import { useScreen } from '@/fixtures'
import { asset } from '@/lib/assets'
import { faDigits } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop, isTablet } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s2-game').default>('s2-game')

useShell(() => ({ nav: 'بازی‌ها', tab: 1, footer: 'desktop', cartCount: fx.value?.cartCount ?? null }))

// Tablet and up use the two-column (desktop) structure, as the design system prescribes.
const wide = isTablet
const bp = computed(() => (fx.value ? (isDesktop.value || wide.value ? fx.value.desktop : fx.value.mobile) : null))

const route = useRoute()
const login = ref({ account: '', password: '', type: '' })
const service = ref<string>()
const selected = ref<string>()
const gameId = ref<string>()
const infoTab = ref(0)
const faqOpen = ref(0)
watch(
  fx,
  (d) => {
    if (!d) return
    service.value = d.service
    // V-04 staging review state: `?state=login` selects 1800 یوسی («ورود به اکانت») with sample login values.
    const loginState = route.query.state === 'login'
    selected.value = loginState ? d.login.packages[0] : d.selected
    login.value = loginState ? { ...d.login.sample } : { account: '', password: '', type: '' }
    gameId.value = d.account.value
    infoTab.value = d.infoTab
  },
  { immediate: true },
)

const pkg = computed(() => fx.value?.packages.find((p) => p.id === selected.value))
// V-04: a «ورود به اکانت» package asks for login fields (with a «رمز» field) instead of the game ID.
const loginPkg = computed(() => !!pkg.value && (fx.value?.login.packages as readonly string[] | undefined)?.includes(pkg.value.id) === true)
// C4: the service choice appears only with 2+ services; the later steps renumber without it.
const multiService = computed(() => (fx.value?.services.length ?? 0) >= 2)
const step = (n: number) => faDigits(multiService.value ? n : n - 1)
// V-06: SegmentedControl only for 2 or 3 services whose labels fit one line at 360 px; otherwise a plain RadioGroup.
// ponytail: the fit is a character budget (2 → 18, 3 → 12 per segment at 360 px); measure the text if labels get exotic.
const segmented = computed(() => {
  const s = fx.value?.services ?? []
  return s.length <= 3 && s.every((x) => x.length <= (s.length === 2 ? 18 : 12))
})
const serviceOptions = computed(() => (fx.value?.services ?? []).map((s) => ({ value: s, label: s })))

// V-06: the long SEO text is collapsed to 8 lines with a fade; the full text stays in the DOM for search engines.
const seoOpen = ref(false)
const seoBody = ref<HTMLElement>()
const seoClipped = ref(true)
watch(seoBody, async (el) => {
  if (!el) return
  await nextTick()
  // ponytail: measured once on mount; a resize that makes the text fit keeps the toggle (harmless).
  seoClipped.value = el.scrollHeight > el.clientHeight + 1
})
// ponytail: the field types/validation are still open (awaiting technical confirmation), so only the
// board's validated sample value shows the success state; real validation comes with the game's field schema.
// DS-04: the BuyBar says why it is disabled.
const buyReason = computed(() =>
  !pkg.value
    ? 'اول یک بسته انتخاب کنید.'
    : loginPkg.value
      ? !login.value.account.trim() || !login.value.password || !login.value.type
        ? 'اطلاعات ورود به اکانت را کامل وارد کنید.'
        : undefined
      : !gameId.value?.trim()
        ? 'آی‌دی بازی را درست وارد کنید.'
        : undefined,
)
const idOk = computed(() => !!fx.value && gameId.value === fx.value.account.value)

function addToCart() {
  // API: POST /cart/rows { packageId, account fields } — one row = one package for one game account.
  // V-04: «رمز» values are not sent until PRD-01 allows them (docs/stage-notes/BIXY-05.md).
  notConnected('GamePage:addToCart')
}
</script>

<template>
  <main v-if="fx && bp" class="gp">
    <Breadcrumb :items="fx.crumbs" />

    <!-- tablet / desktop: purchase card + aside -->
    <div v-if="wide" class="gp-cols">
      <section class="gp-card">
        <div class="gp-head">
          <BxPicture class="gp-cover" :src="asset(fx.game.cover) || asset('Banners/game-placeholder.png')" :alt="fx.game.coverAlt" eager />
          <div class="gp-head__body">
            <h1 dir="auto" class="gp-title">{{ fx.game.name }}</h1>
            <p class="gp-tagline">{{ fx.game.tagline }}</p>
            <div class="gp-chips">
              <StatusChip v-for="c in fx.game.chips" :key="c.label" :tone="c.tone as Tone" :icon="c.icon" size="sm">{{ c.label }}</StatusChip>
            </div>
          </div>
        </div>

        <div v-if="multiService" class="gp-step gp-step--service">
          <h2 id="gp-service" class="gp-h2">{{ step(1) }}. نوع خدمت</h2>
          <SegmentedControl v-if="segmented" v-model:value="service" :options="fx.services" label="نوع خدمت" />
          <RadioGroup v-else v-model:value="service" label="نوع خدمت" :options="serviceOptions" />
        </div>

        <div class="gp-step">
          <div class="gp-step__head">
            <h2 class="gp-h2">{{ step(2) }}. بسته را انتخاب کنید</h2>
            <StatusChip tone="neutral" size="sm">{{ fx.priceNote }}</StatusChip>
          </div>
          <PackagePicker id="packages" v-model:selected="selected" layout="list" :unit="fx.unit" :packages="fx.packages" />
        </div>

        <div class="gp-account">
          <div class="gp-step__head gp-step__head--wrap">
            <h2 class="gp-h2">{{ step(3) }}. اطلاعات اکانت<template v-if="pkg"> برای بسته <bdi class="bx-id">{{ pkg.amount }}</bdi> {{ fx.unit }}</template></h2>
          </div>
          <div class="gp-account__grid">
            <LoginFields v-if="loginPkg" v-model="login" :notice="fx.login.notice" :types="fx.login.types" />
            <TextField v-else v-model:value="gameId" :label="fx.account.label" dir="ltr" required :success="idOk && fx.account.success" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />
            <Notice tone="info">{{ bp.notice }}</Notice>
          </div>
        </div>

        <div class="gp-buy">
          <BuyBar :amount="pkg?.price ?? 0" :sticky="false" :disabled="!!buyReason" :disabled-reason="buyReason" @action="addToCart" />
        </div>
      </section>

      <aside class="gp-aside">
        <section class="gp-panel">
          <h2 class="gp-h2">درباره <span dir="auto">{{ fx.game.name }}</span></h2>
          <p class="gp-about">{{ fx.game.about }}</p>
        </section>
        <section class="gp-panel">
          <h2 class="gp-h2">راهنمای ورود اطلاعات</h2>
          <ProgressSteps :steps="fx.guide" />
        </section>
        <section class="gp-faq">
          <h2 class="gp-h2">پرسش‌های پرتکرار</h2>
          <Accordion v-model:open="faqOpen" :items="bp.faq" />
        </section>
      </aside>
    </div>

    <!-- mobile: one column -->
    <template v-else>
      <section class="gp-head gp-head--card">
        <BxPicture class="gp-cover" :src="asset(fx.game.cover) || asset('Banners/game-placeholder.png')" :alt="fx.game.coverAlt" eager />
        <div class="gp-head__body">
          <h1 dir="auto" class="gp-title">{{ fx.game.name }}</h1>
          <p class="gp-tagline">{{ fx.game.tagline }}</p>
          <div class="gp-chips">
            <StatusChip v-for="c in fx.game.chips" :key="c.label" :tone="c.tone as Tone" :icon="c.icon" size="sm">{{ c.label }}</StatusChip>
          </div>
        </div>
      </section>

      <section v-if="multiService" class="gp-step">
        <h2 class="gp-h2">{{ step(1) }}. نوع خدمت</h2>
        <SegmentedControl v-if="segmented" v-model:value="service" :options="fx.services" label="نوع خدمت" />
        <RadioGroup v-else v-model:value="service" label="نوع خدمت" :options="serviceOptions" />
      </section>

      <section class="gp-step">
        <div class="gp-step__head">
          <h2 class="gp-h2">{{ step(2) }}. بسته را انتخاب کنید</h2>
          <StatusChip tone="neutral" size="sm">{{ fx.priceNote }}</StatusChip>
        </div>
        <PackagePicker id="packages" v-model:selected="selected" layout="list" :unit="fx.unit" :packages="fx.packages" />
      </section>

      <section class="gp-account">
        <div class="gp-step__head">
          <h2 class="gp-h2">{{ step(3) }}. اطلاعات اکانت</h2>
          <span v-if="pkg" class="gp-for">برای بسته <bdi>{{ pkg.amount }}</bdi> {{ fx.unit }}</span>
        </div>
        <LoginFields v-if="loginPkg" v-model="login" :notice="fx.login.notice" :types="fx.login.types" />
        <TextField v-else v-model:value="gameId" :label="fx.account.label" dir="ltr" required :success="idOk && fx.account.success" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />
        <Notice tone="info">{{ bp.notice }}</Notice>
      </section>

      <section class="gp-info">
        <h2 class="gp-h2">درباره <span dir="auto">{{ fx.game.name }}</span></h2>
        <p class="gp-about">{{ fx.game.about }}</p>
        <Tabs v-model:active="infoTab" variant="pill" :items="fx.infoTabs" />
        <ProgressSteps v-if="infoTab === 1" :steps="fx.guide" />
        <Accordion v-else-if="infoTab === 2" v-model:open="faqOpen" :items="bp.faq" />
      </section>

      <Teleport defer to="#bx-bottom-slot">
        <BuyBar :amount="pkg?.price ?? 0" :disabled="!!buyReason" :disabled-reason="buyReason" @action="addToCart" />
      </Teleport>
    </template>

    <!-- DESIGN REVIEW NEEDED: V-06 -->
    <section v-if="fx.seo.length" class="gp-seo" aria-labelledby="gp-seo-h">
      <h2 id="gp-seo-h" class="gp-h2">درباره <span dir="auto">{{ fx.game.name }}</span></h2>
      <div id="gp-seo-body" ref="seoBody" :class="['gp-seo__body', { 'is-open': seoOpen, 'is-clipped': seoClipped && !seoOpen }]">
        <template v-for="(b, i) in fx.seo" :key="i">
          <ul v-if="b.type === 'ul'"><li v-for="li in b.items" :key="li">{{ li }}</li></ul>
          <h3 v-else-if="b.type === 'h3'">{{ b.text }}</h3>
          <p v-else>{{ b.text }}</p>
        </template>
      </div>
      <Button
        v-if="seoClipped"
        class="gp-seo__toggle"
        variant="ghost"
        size="sm"
        aria-controls="gp-seo-body"
        :aria-expanded="seoOpen ? 'true' : 'false'"
        @click="seoOpen = !seoOpen"
      >{{ seoOpen ? 'بستن' : 'ادامه مطلب' }}</Button>
    </section>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.gp {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding: 12px 16px 32px;
}
.gp-h2 {
  font-size: 18px;
  line-height: 28px;
  font-weight: 800;
}
.gp-head {
  display: flex;
  gap: 14px;
  align-items: center;
}
.gp-head--card {
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.gp-cover {
  width: 84px;
  height: 84px;
  border-radius: 16px;
  object-fit: cover;
  flex: none;
}
.gp-head__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.gp-title {
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.gp-tagline {
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.gp-chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.gp-step {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.gp-step__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.gp-step__head--wrap {
  flex-wrap: wrap;
}
.gp-account {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--surface);
  border: 1.5px solid var(--brand);
  border-radius: 20px;
}
.gp-for {
  font-size: 12px;
  line-height: 18px;
  color: var(--brand-fg);
  font-weight: 700;
}
.gp-info,
.gp-faq {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.gp-about {
  font-size: 14px;
  line-height: 26px;
  color: var(--fg-2);
}

/* two-column structure (tablet and desktop) */
.gp-cols {
  display: flex;
  gap: var(--space-6);
  align-items: flex-start;
}
.gp-card {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding: 28px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 28px;
}
.gp-card .gp-head {
  gap: 18px;
}
.gp-card .gp-cover {
  width: 104px;
  height: 104px;
  border-radius: 20px;
}
.gp-card .gp-head__body {
  gap: 8px;
}
.gp-card .gp-tagline {
  font-size: 14px;
  line-height: 24px;
}
.gp-step--service {
  max-width: 420px;
}
.gp-card .gp-account {
  gap: 14px;
  padding: 20px;
  background: var(--bg);
}
.gp-account__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}
.gp-buy {
  margin: 0 -28px -28px;
  border-radius: 0 0 28px 28px;
  overflow: hidden;
}
.gp-aside {
  flex: 0 0 280px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.gp-seo {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
/* Article-body text (s4-article): 15/28 mobile, 16/30 desktop; collapsed to 8 lines with a fade to the card. */
.gp-seo__body {
  --gp-seo-line: 28px;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 15px;
  line-height: var(--gp-seo-line);
  max-height: calc(8 * var(--gp-seo-line));
  overflow: hidden;
}
.gp-seo__body.is-open {
  max-height: none;
}
.gp-seo__body.is-clipped::after {
  content: '';
  position: absolute;
  inset: auto 0 0;
  height: calc(2 * var(--gp-seo-line));
  background: linear-gradient(to bottom, transparent, var(--surface));
  pointer-events: none;
}
.gp-seo__body p,
.gp-seo__body ul {
  margin: 0;
}
.gp-seo__body ul {
  padding-inline-start: 20px;
}
.gp-seo__body h3 {
  margin: 0;
  font-size: 16px;
  line-height: 28px;
  font-weight: 800;
}
.gp-seo__body a {
  color: var(--brand-fg);
}
.gp-seo__toggle {
  align-self: flex-start;
}
.gp-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}

@media (min-width: 1200px) {
  .gp {
    width: 100%;
    max-width: 1200px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: 24px 32px 64px;
  }
  .gp-title {
    font-size: 28px;
    line-height: 40px;
  }
  .gp-cols {
    flex-wrap: wrap;
  }
  .gp-card {
    flex: 999 1 560px;
  }
  .gp-aside {
    flex: 1 1 340px;
  }
  .gp-account__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .gp-seo {
    padding: 24px;
  }
  .gp-seo__body {
    --gp-seo-line: 30px;
    font-size: 16px;
  }
  .gp-seo__body h3 {
    font-size: 18px;
    line-height: 30px;
  }
}
</style>
