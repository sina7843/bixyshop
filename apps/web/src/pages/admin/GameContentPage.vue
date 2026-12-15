<script setup lang="ts">
// F-UI-12 (b) (D16, V-06): the texts of one game page: «معرفی», «راهنمای خرید», «پرسش‌های رایج» and the «سئو» group
// (address, Google title and meta with counters, rich «متن سئو» with the blog editor's tools, no «جدول»).
// API: GET/PUT /admin/content/games/:gameSlug (docs/stage-notes/BIXY-02.md).
import { computed, ref, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Breadcrumb, Button, IconButton, Select, TextField } from '@/ds'
import ImageBlockDialog from '@/components/ImageBlockDialog.vue'
import PageState from '@/components/PageState.vue'
import SeoFields from '@/components/SeoFields.vue'
import { useScreen } from '@/fixtures'
import { faDigits } from '@/lib/format'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

type Fx = typeof import('@/fixtures/screens/s5-admin-game-content').default
const { data: fx, state: screen, retry } = useScreen<Fx>('s5-admin-game-content')
const route = useRoute()
const router = useRouter()

const form = ref<Fx | null>(null)
watchEffect(() => {
  if (fx.value && !form.value) form.value = structuredClone(fx.value)
})
// ponytail: every game opens the PUBG Mobile sample until the content API serves each game's own texts.
const game = computed({
  get: () => String(route.params.gameSlug ?? ''),
  set: (slug: string) => router.replace({ params: { gameSlug: slug }, query: route.query }),
})
const gameName = computed(() => fx.value?.games.find((g) => g.value === game.value)?.label ?? form.value?.name ?? '')
const crumbs = computed(() => [{ label: 'متن‌ها و پیامک‌ها', to: { name: 'admin-texts' } }, 'صفحه بازی', gameName.value])

const faqOpen = ref(0)
function moveFaq(i: number, by: -1 | 1) {
  const list = form.value?.faq
  const j = i + by
  if (!list || j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j]!, list[i]!]
  faqOpen.value = j
}
function addFaq() {
  form.value?.faq.push({ q: '', a: '' })
  faqOpen.value = (form.value?.faq.length ?? 1) - 1
}

const imageOpen = ref(false)
function tool(label: string) {
  if (label === 'تصویر') imageOpen.value = true
  else notConnected('GameContentPage:' + label)
}
function addImage() {
  imageOpen.value = false
  // API: POST /admin/media, then insert the image block into «متن سئو» (same as the blog editor, D26)
  notConnected('GameContentPage:تصویر')
}
function save() {
  // API: PUT /admin/content/games/:gameSlug { about, guide[], faq[], seo: { slug, title, meta, body } }
  notConnected('GameContentPage:save')
}
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: F-UI-12 (b) game page content -->
  <main v-if="form" class="adm-page gc">
    <div class="gc__head">
      <Breadcrumb :items="crumbs" />
      <h1 class="gc__h1">محتوای صفحه <bdi>{{ gameName }}</bdi></h1>
    </div>
    <div class="gc__pick">
      <Select v-model:value="game" label="بازی" :options="form.games" />
    </div>

    <div class="gc__grid">
      <div class="gc__col">
        <section class="gc__card" aria-labelledby="gc-about">
          <h2 id="gc-about" class="gc__h2">معرفی</h2>
          <TextField v-model:value="form.about" label="متن معرفی" multiline :rows="4" />
        </section>

        <section class="gc__card" aria-labelledby="gc-guide">
          <h2 id="gc-guide" class="gc__h2">راهنمای خرید</h2>
          <div v-for="(_, i) in form.guide" :key="i" class="gc__line">
            <TextField v-model:value="form.guide[i]" :label="`مرحله ${faDigits(i + 1)}`" />
            <IconButton icon="trash" :label="`حذف مرحله ${faDigits(i + 1)}`" variant="ghost" @click="form.guide.splice(i, 1)" />
          </div>
          <Button variant="ghost" size="sm" icon="plus" @click="form.guide.push('')">افزودن مرحله</Button>
        </section>

        <section class="gc__card" aria-labelledby="gc-faq">
          <h2 id="gc-faq" class="gc__h2">پرسش‌های رایج</h2>
          <!-- Accordion editor: the DS Accordion look (bx-acc), each item opens to its question and answer fields. -->
          <div class="bx-acc">
            <details v-for="(f, i) in form.faq" :key="i" class="bx-acc__item" :open="i === faqOpen" @toggle="($event.target as HTMLDetailsElement).open && (faqOpen = i)">
              <summary><span>{{ f.q || 'پرسش تازه' }}</span></summary>
              <div class="gc__qa">
                <TextField v-model:value="f.q" label="پرسش" />
                <TextField v-model:value="f.a" label="پاسخ" multiline :rows="3" />
                <div class="gc__qa-acts">
                  <IconButton class="gc__up" icon="chevron-down" :label="`بالا بردن پرسش ${faDigits(i + 1)}`" variant="ghost" size="sm" :disabled="i === 0" @click="moveFaq(i, -1)" />
                  <IconButton icon="chevron-down" :label="`پایین بردن پرسش ${faDigits(i + 1)}`" variant="ghost" size="sm" :disabled="i === form.faq.length - 1" @click="moveFaq(i, 1)" />
                  <IconButton icon="trash" :label="`حذف پرسش ${faDigits(i + 1)}`" variant="ghost" size="sm" @click="form.faq.splice(i, 1)" />
                </div>
              </div>
            </details>
          </div>
          <Button variant="ghost" size="sm" icon="plus" @click="addFaq">افزودن پرسش</Button>
        </section>
      </div>

      <section class="gc__card" aria-labelledby="gc-seo">
        <h2 id="gc-seo" class="gc__h2">سئو</h2>
        <SeoFields
          v-model:slug="form.slug"
          v-model:title="form.seoTitle"
          v-model:meta="form.metaDescription"
          slug-label="نشانی صفحه"
          title-label="عنوان صفحه در گوگل"
          :slug-prefix="form.slugPrefix"
          :seo-path="form.seoPath"
        />
        <span id="gc-seo-text" class="gc__label">متن سئو</span>
        <div class="gc__tools" role="toolbar" aria-label="ابزار متن سئو">
          <template v-for="t in form.tools" :key="t.label">
            <Button v-if="isDesktop" variant="ghost" size="sm" :icon="t.icon" @click="tool(t.label)">{{ t.label }}</Button>
            <IconButton v-else :icon="t.icon" :label="t.label" variant="ghost" @click="tool(t.label)" />
          </template>
        </div>
        <!-- ponytail: contenteditable seeded from the sample, like the blog editor; the real rich-text editor comes with its API -->
        <div class="gc__body" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="gc-seo-text">
          <template v-for="(b, i) in form.seo" :key="i">
            <h3 v-if="b.type === 'h3'">{{ b.text }}</h3>
            <ul v-else-if="b.type === 'ul'"><li v-for="it in b.items" :key="it">{{ it }}</li></ul>
            <p v-else>{{ b.text }}</p>
          </template>
        </div>
        <span class="gc__hint">این متن در پایین صفحه بازی با «ادامه مطلب» نمایش داده می‌شود.</span>
      </section>
    </div>

    <div class="gc__actions">
      <Button variant="primary" :block="!isDesktop" icon="check" @click="save">ذخیره محتوا</Button>
    </div>
    <ImageBlockDialog v-if="imageOpen" @add="addImage" @close="imageOpen = false" />
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.gc__head { display: flex; flex-direction: column; gap: var(--space-1); }
.gc__h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.gc__pick { max-width: 360px; }
.gc__grid, .gc__col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.gc__card { display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.gc__h2 { margin: 0; font-size: 15px; line-height: 24px; font-weight: 800; }
.gc__line { display: flex; align-items: flex-end; gap: var(--space-1); }
.gc__line > :first-child { flex-grow: 1; }
.gc__qa { display: flex; flex-direction: column; gap: 10px; padding-block-end: 10px; }
.gc__qa-acts { display: flex; justify-content: flex-end; }
.gc__up :deep(svg) { transform: rotate(180deg); }
.gc__label { font-size: 13px; line-height: 20px; font-weight: 700; }
.gc__tools { display: flex; gap: 6px; overflow-x: auto; padding: 6px; border-radius: 14px; background: var(--surface-2); }
.gc__body { display: flex; flex-direction: column; gap: 10px; min-height: 120px; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: 14px; font-size: 14px; line-height: 26px; }
.gc__body p, .gc__body ul { margin: 0; }
.gc__body h3 { margin: 0; font-size: 15px; line-height: 24px; font-weight: 800; }
.gc__body ul { padding-inline-start: 20px; }
.gc__hint { font-size: 11.5px; line-height: 18px; color: var(--fg-3); }
@media (min-width: 1200px) {
  .gc__h1 { font-size: 24px; line-height: 36px; }
  .gc__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4); align-items: start; }
  .gc__card { padding: 16px; border-radius: 20px; }
  .gc__tools { flex-wrap: wrap; overflow-x: visible; padding: 8px; }
}
</style>
