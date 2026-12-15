<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { Breadcrumb, Button, Checkbox, Icon, IconButton, Select, StatusChip, Tabs, TextField } from '@/ds'
import { useScreen } from '@/fixtures'
import { asset } from '@/lib/assets'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'
import ImageBlockDialog from '@/components/ImageBlockDialog.vue'

type Fx = typeof import('@/fixtures/screens/s5-admin-blog-editor').default
const { data: fx, state: screen, retry } = useScreen<Fx>('s5-admin-blog-editor')

// Editable copy of the article; the fixture is only the initial state.
// F-UI-11: /admin/content/blog/new is an empty article (the fixture only gives the option lists and the tools).
const route = useRoute()
const isNew = computed(() => route.params.articleSlug === 'new')
const form = ref<Fx | null>(null)
watchEffect(() => {
  if (!fx.value || form.value) return
  const f = structuredClone(fx.value)
  if (isNew.value) {
    Object.assign(f, { cover: '', title: '', titleHelp: '', status: 'draft', publishAt: '', onHome: false, slug: '', seoTitle: '', seoTitleHelp: '۰ از ۶۰ نویسه', metaDescription: '', metaHelp: '۰ از ۱۶۰ نویسه', game: 'none' })
    f.related = f.related.map((r) => ({ ...r, on: false }))
    for (const v of [f.desktop, f.mobile]) Object.assign(v, { crumbs: ['بلاگ', 'مطلب جدید'], saved: 'هنوز ذخیره نشده', body: [{ type: 'hint', text: 'متن مقاله را اینجا بنویسید.' }] })
  }
  form.value = f
})

const view = computed(() => (form.value ? (isDesktop.value ? form.value.desktop : form.value.mobile) : null))
const tab = ref(0) // mobile: متن / انتشار / سئو / مرتبط

const busy = ref<'' | 'save' | 'publish'>('')
function save() {
  // API: PUT /admin/blog/articles/:articleSlug (draft)
  notConnected('BlogEditorPage:save')
}
// D26: «تصویر» opens the image block form; the other tools wait for the rich-text editor.
const imageOpen = ref(false)
function tool(label: string) {
  if (label === 'تصویر') imageOpen.value = true
  else notConnected('BlogEditorPage:' + label)
}
function addImage() {
  imageOpen.value = false
  // API: POST /admin/media (jpg/png/webp ≤ 2 MB) → insert { type: 'image', src, alt, caption, width, height } into the body
  notConnected('BlogEditorPage:تصویر')
}
function publish() {
  // API: POST /admin/blog/articles/:articleSlug/publish
  notConnected('BlogEditorPage:publish')
}
</script>

<template>
  <main v-if="form && view" class="adm-page be">
    <div class="be__head">
      <div class="be__titles">
        <Breadcrumb :items="view.crumbs" />
        <h1 class="be__h1">{{ isNew ? 'مطلب جدید' : 'ویرایش مقاله' }}</h1>
        <span class="be__meta"><StatusChip tone="neutral" size="sm" icon="edit">{{ form.statusLabel }}</StatusChip>{{ view.saved }}</span>
      </div>
      <div v-if="isDesktop" class="be__actions">
        <!-- API: GET /admin/blog/articles/:articleSlug/preview -->
        <Button @click="notConnected('BlogEditorPage:پیش‌نمایش')" variant="ghost" size="sm" icon="eye">پیش‌نمایش</Button>
        <Button variant="secondary" size="sm" icon="check" :loading="busy === 'save'" :disabled="busy === 'publish'" @click="save">ذخیره پیش‌نویس</Button>
        <Button variant="primary" size="sm" icon="send" :loading="busy === 'publish'" :disabled="busy === 'save'" @click="publish">انتشار</Button>
      </div>
    </div>

    <Tabs v-if="!isDesktop" v-model:active="tab" :items="form.mobile.editTabs" variant="pill" />

    <div class="be__grid">
      <section v-show="isDesktop || tab === 0" class="be__card be__card--text" aria-label="متن مقاله">
        <TextField v-model:value="form.title" label="عنوان مقاله" :help="isDesktop ? form.titleHelp : undefined" />
        <div class="be__cover">
          <img v-if="asset(form.cover)" :src="asset(form.cover)" alt="کاور مقاله" />
          <div v-else class="be__cover-empty"><Icon name="image" :size="26" /><span>هنوز کاوری انتخاب نشده</span></div>
          <!-- API: POST /admin/media (cover upload) -->
          <div class="be__cover-act"><Button @click="notConnected('BlogEditorPage:تغییر کاور')" variant="secondary" size="sm" icon="image">تغییر کاور</Button></div>
        </div>
        <div class="be__tools" role="toolbar" aria-label="ابزار متن">
          <template v-for="t in view.tools" :key="t.label">
            <Button @click="tool(t.label)" v-if="isDesktop" variant="ghost" size="sm" :icon="t.icon">{{ t.label }}</Button>
            <IconButton @click="tool(t.label)" v-else :icon="t.icon" :label="t.label" variant="ghost" />
          </template>
        </div>
        <!-- ponytail: plain contenteditable seeded from the fixture; swap for the real rich-text editor with the blog API -->
        <div class="be__body" contenteditable="true" role="textbox" aria-multiline="true" aria-label="متن مقاله">
          <template v-for="(b, i) in view.body" :key="i">
            <h2 v-if="b.type === 'h2'" class="be__body-h">{{ b.text }}</h2>
            <div v-else-if="b.type === 'image'" class="be__slot" contenteditable="false"><Icon name="image" :size="22" />{{ b.text }}</div>
            <p v-else :class="{ 'be__hint': b.type === 'hint' }">{{ b.text }}</p>
          </template>
        </div>
      </section>

      <!-- Mobile board: one combined card under the text -->
      <section v-if="!isDesktop && tab === 0" class="be__card">
        <h2 class="be__h2">انتشار و سئو</h2>
        <Select v-model:value="form.category" label="دسته" :options="form.cats" />
        <TextField v-model:value="form.slug" label="نامک" dir="ltr" />
        <TextField v-model:value="form.metaDescription" label="توضیح متا" multiline :rows="3" :help="form.metaHelp" />
      </section>

      <div v-if="isDesktop || tab > 0" class="be__side">
        <section v-if="isDesktop || tab === 1" class="be__card">
          <h2 class="be__h2">انتشار</h2>
          <Select v-model:value="form.status" label="وضعیت" :options="form.states" />
          <TextField v-model:value="form.publishAt" label="زمان انتشار" help="خالی بماند تا همان لحظه منتشر شود" />
          <Select v-model:value="form.category" label="دسته" :options="form.cats" />
          <Checkbox v-model:checked="form.onHome" label="در بخش بلاگ صفحه اصلی نشان داده شود" />
        </section>
        <section v-if="isDesktop || tab === 2" class="be__card">
          <h2 class="be__h2">سئو</h2>
          <TextField v-model:value="form.slug" label="نامک" dir="ltr" :prefix="form.slugPrefix" />
          <TextField v-model:value="form.seoTitle" label="عنوان در نتایج جست‌وجو" :help="form.seoTitleHelp" />
          <TextField v-model:value="form.metaDescription" label="توضیح متا" multiline :rows="3" :help="form.metaHelp" />
          <div class="be__serp">
            <span class="be__serp-cap">پیش‌نمایش در گوگل</span>
            <bdi dir="ltr" class="be__serp-url">{{ form.seoPath }}{{ form.slug }}</bdi>
            <b class="be__serp-title">{{ form.seoTitle }}</b>
            <span class="be__serp-desc">{{ form.metaDescription }}</span>
          </div>
        </section>
        <section v-if="isDesktop || tab === 3" class="be__card be__card--rel">
          <h2 class="be__h2">بازی و مقاله‌های مرتبط</h2>
          <Select v-model:value="form.game" label="بازی مرتبط" :options="form.games" help="دکمه خرید همین بازی پایین مقاله می‌آید" />
          <Checkbox v-for="r in form.related" :key="r.t" v-model:checked="r.on" :label="r.t" />
        </section>
      </div>
    </div>

    <template v-if="!isDesktop">
      <Button variant="primary" size="lg" block icon="send" :loading="busy === 'publish'" :disabled="busy === 'save'" @click="publish">انتشار</Button>
      <div class="be__pair">
        <Button variant="secondary" block icon="check" :loading="busy === 'save'" :disabled="busy === 'publish'" @click="save">ذخیره پیش‌نویس</Button>
        <!-- API: GET /admin/blog/articles/:articleSlug/preview -->
        <Button @click="notConnected('BlogEditorPage:پیش‌نمایش')" variant="ghost" block icon="eye">پیش‌نمایش</Button>
      </div>
    </template>
    <ImageBlockDialog v-if="imageOpen" @add="addImage" @close="imageOpen = false" />
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.be__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.be__titles {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.be__h1 {
  margin: 0;
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
.be__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--fg-3);
}
.be__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.be__grid,
.be__side {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.be__card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.be__card--text {
  gap: 12px;
}
.be__h2 {
  margin: 0;
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.be__cover {
  position: relative;
  border-radius: 16px;
  overflow: hidden;
  border: 1px solid var(--line);
}
.be__cover img {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
}
.be__cover-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  aspect-ratio: 16 / 7;
  border: 1.5px dashed var(--line-strong);
  border-radius: inherit;
  background: var(--surface-2);
  color: var(--fg-3);
  font-size: 12px;
}
.be__cover-act {
  position: absolute;  inset-inline-start: 10px;
  bottom: 10px;
  display: flex;
  gap: 8px;
}
.be__tools {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 6px;
  border-radius: 14px;
  background: var(--surface-2);
}
.be__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 14.5px;
  line-height: 27px;
}
.be__body p {
  margin: 0;
}
.be__body-h {
  margin: 0;
  font-size: 17px;
  line-height: 28px;
  font-weight: 800;
}
.be__hint {
  color: var(--fg-3);
}
.be__slot {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  border: 1px dashed var(--line-strong);
  border-radius: 14px;
  color: var(--fg-3);
  font-size: 13px;
}
.be__serp {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px;
  border-radius: 14px;
  background: var(--surface-2);
}
.be__serp-cap {
  font-size: 11.5px;
  color: var(--fg-3);
}
.be__serp-url {
  font-size: 12px;
  color: var(--ok);
  text-align: start; /* LTR URL: the visual left */
}
.be__serp-title {
  font-size: 15px;
  line-height: 24px;
  color: var(--brand-fg);
}
.be__serp-desc {
  font-size: 12.5px;
  line-height: 20px;
  color: var(--fg-2);
}
.be__pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

@media (min-width: 1200px) {
  .be__h1 {
    font-size: 24px;
    line-height: 36px;
  }
  .be__meta {
    font-size: 12.5px;
  }
  .be__grid {
    display: grid;
    grid-template-columns: minmax(0, 1.7fr) minmax(300px, 1fr);
    gap: 16px;
    align-items: start;
  }
  .be__side {
    gap: 16px;
  }
  .be__card {
    padding: 16px;
    border-radius: 20px;
  }
  .be__card--text {
    gap: 14px;
    padding: 18px;
  }
  .be__card--rel {
    gap: 8px;
  }
  .be__h2 {
    font-size: 16px;
    line-height: 26px;
  }
  .be__cover {
    border-radius: 18px;
  }
  .be__cover img {
    aspect-ratio: 16 / 7;
  }
  .be__cover-act {
    inset-inline-start: 12px;
    bottom: 12px;
  }
  .be__tools {
    flex-wrap: wrap;
    overflow-x: visible;
    padding: 8px;
  }
  .be__body {
    gap: 12px;
    padding: 4px 4px 8px;
    font-size: 15px;
    line-height: 28px;
  }
  .be__body-h {
    font-size: 18px;
    line-height: 30px;
  }
}
</style>
