<script setup lang="ts">
// BIXY-02: suppliers (PRD §7, §9 Inventory). Provenance is required: a compliance review cites it. Not designed.
import { ref } from 'vue'
import { Button, Select, StatusChip, Switch, TextField } from '@/ds'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { api, errorMessage } from '@/lib/api'
import { SUPPLIER_KIND_FA, type Supplier } from '@/lib/admin-catalog'
import { toast } from '@/lib/toast'

const { data, state, retry } = useScreen<Supplier[]>('admin-suppliers', {
  load: () => api<{ suppliers: Supplier[] }>('/api/admin/suppliers').then((r) => r.suppliers),
  isEmpty: (s) => !s.length,
})
const KINDS = Object.entries(SUPPLIER_KIND_FA).map(([value, label]) => ({ value, label }))
const open = ref(false)
const form = ref({ name: '', kind: 'distributor', provenance: '', contact: '' })
const busy = ref(false)

async function run(task: () => Promise<unknown>, done: string) {
  busy.value = true
  try {
    await task()
    toast(done)
    await retry()
    return true
  } catch (e) {
    toast(errorMessage(e), 'err')
    return false
  } finally {
    busy.value = false
  }
}
function add() {
  form.value = { name: '', kind: 'distributor', provenance: '', contact: '' }
  open.value = true
}
async function submit() {
  const f = form.value
  if (await run(() => api('/api/admin/suppliers', { method: 'POST', body: { name: f.name, kind: f.kind, provenance: f.provenance, contactRef: f.contact } }), 'تأمین‌کننده ثبت شد.')) open.value = false
}
const toggle = (s: Supplier, active: boolean) =>
  run(() => api(`/api/admin/suppliers/${s.id}`, { method: 'PATCH', body: { status: active ? 'active' : 'suspended' } }), active ? 'تأمین‌کننده فعال شد.' : 'تأمین‌کننده غیرفعال شد؛ بسته‌های وابسته از فروش خارج شدند.')
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: BIXY-02 suppliers -->
  <main v-if="data || state === 'empty'" class="adm-page sp">
    <div class="sp__head">
      <h1 class="sp__h1">تأمین‌کننده‌ها</h1>
      <Button variant="secondary" size="sm" icon="plus" @click="add">تأمین‌کننده‌ی تازه</Button>
    </div>
    <p v-if="!data?.length" class="sp__hint">هنوز تأمین‌کننده‌ای ثبت نشده است.</p>
    <article v-for="s in data ?? []" :key="s.id" class="sp__card">
      <div class="sp__row">
        <b dir="auto">{{ s.name }}</b>
        <StatusChip :tone="s.status === 'active' ? 'ok' : 'neutral'" size="sm">{{ s.status === 'active' ? 'فعال' : 'غیرفعال' }}</StatusChip>
      </div>
      <span class="sp__hint">{{ SUPPLIER_KIND_FA[s.kind] }}<template v-if="s.contactRef">، <bdi dir="auto">{{ s.contactRef }}</bdi></template></span>
      <p class="sp__prov" dir="auto">{{ s.provenance }}</p>
      <Switch :checked="s.status === 'active'" :disabled="busy" :label="`فعال بودن ${s.name}`" @change="(v: boolean) => toggle(s, v)" />
    </article>
    <FormDialog v-if="open" title="تأمین‌کننده‌ی تازه" submit-label="ثبت" @submit="submit" @close="open = false">
      <TextField v-model:value="form.name" label="نام" required />
      <Select v-model:value="form.kind" label="نوع" :options="KINDS" />
      <TextField v-model:value="form.provenance" label="منشأ کالا و قرارداد" required multiline :rows="3" help="قرارداد، زنجیره‌ی توزیع یا مدرکی که نشان می‌دهد کالا از کجا می‌آید." />
      <TextField v-model:value="form.contact" label="مرجع تماس" dir="auto" />
    </FormDialog>
  </main>
  <PageState v-else :state="state" @retry="retry" />
</template>

<style scoped>
.sp__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.sp__h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.sp__card { display: flex; flex-direction: column; gap: var(--space-2); max-width: 720px; padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.sp__row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.sp__hint { margin: 0; font-size: 12px; line-height: 20px; color: var(--fg-3); }
.sp__prov { margin: 0; font-size: 13px; line-height: 22px; color: var(--fg-2); }
</style>
