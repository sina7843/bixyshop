<script setup lang="ts">
// F-UI-11 (D17): article list of the admin blog. «مطلب جدید» opens the empty editor, a row opens its editor,
// delete goes through ConfirmDialog. API: GET/DELETE /admin/blog/articles (docs/stage-notes/BIXY-02.md).
import { ref } from 'vue'
import { Button, ConfirmDialog, DataTable, IconButton, StatusChip, type DataTableColumn } from '@/ds'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

type Fx = typeof import('@/fixtures/screens/s5-admin-blog-list').default
type Article = Fx['articles'][number]
const { data: fx, state: screen, retry } = useScreen<Fx>('s5-admin-blog-list', { isEmpty: (d) => !d.articles.length })

const STATUS: Record<Article['status'], { label: string; tone: 'neutral' | 'warn' | 'ok' }> = {
  draft: { label: 'پیش‌نویس', tone: 'neutral' },
  scheduled: { label: 'زمان‌بندی‌شده', tone: 'warn' },
  published: { label: 'منتشرشده', tone: 'ok' },
}
const columns: DataTableColumn[] = [
  { key: 'title', label: 'عنوان' },
  { key: 'category', label: 'دسته' },
  { key: 'status', label: 'وضعیت' },
  { key: 'date', label: 'تاریخ' },
  { key: 'act', label: 'اقدام', width: 56 },
]
const editor = (slug: string) => ({ name: 'admin-blog-editor', params: { articleSlug: slug } })

const removing = ref<Article | null>(null)
function remove() {
  // API: DELETE /admin/blog/articles/:slug
  removing.value = null
  notConnected('BlogListPage:حذف')
}
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: F-UI-11 -->
  <main v-if="fx" class="adm-page bl">
    <div class="bl__head">
      <h1 class="bl__h1">بلاگ</h1>
      <Button variant="primary" :size="isDesktop ? 'sm' : 'md'" icon="plus" :to="editor('new')">مطلب جدید</Button>
    </div>
    <DataTable :columns="columns" :rows="fx.articles" row-key="slug" label="مطلب‌های بلاگ">
      <template #cell-title="{ row }">
        <RouterLink class="bl__link" :to="editor(row.slug)">{{ row.title }}</RouterLink>
      </template>
      <template #cell-status="{ row }">
        <StatusChip :tone="STATUS[row.status].tone" size="sm">{{ STATUS[row.status].label }}</StatusChip>
      </template>
      <template #cell-act="{ row }">
        <IconButton icon="trash" :label="`حذف ${row.title}`" variant="ghost" size="sm" @click="removing = row" />
      </template>
    </DataTable>
    <ConfirmDialog v-if="removing" :title="`حذف «${removing.title}»؟`" confirm-label="حذف" danger @confirm="remove" @cancel="removing = null">
      این مطلب از بلاگ و نتایج جست‌وجو برداشته می‌شود و برگشت‌پذیر نیست.
    </ConfirmDialog>
  </main>
  <PageState v-else :state="screen" :empty="{ title: 'هنوز مطلبی ننوشته‌اید', action: { label: 'مطلب جدید', icon: 'plus', to: editor('new') } }" @retry="retry" />
</template>

<style scoped>
.bl__head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
.bl__h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.bl__link { display: inline-flex; align-items: center; min-height: 44px; color: var(--fg); font-weight: 800; text-decoration: none; }
.bl__link:hover { color: var(--brand-fg); }
@media (min-width: 1200px) {
  .bl__h1 { font-size: 24px; line-height: 36px; }
}
</style>
