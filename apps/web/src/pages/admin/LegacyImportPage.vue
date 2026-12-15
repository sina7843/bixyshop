<!-- s5-admin-legacy-import (A10): preview and confirm the import of legacy customer profiles. -->
<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import { Button, Checkbox, ConfirmDialog, Icon, Notice, Pagination, ProgressSteps, Select, StatusChip, Tabs, TextField } from '@/ds'
import { useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'
import { isIranMobile } from '@bixyshop/shared'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-legacy-import').default>('s5-admin-legacy-import')

const tab = ref(0)
const page = ref(1)
const confirmed = ref(false)
const importing = ref(false)
const manualOpen = ref(false)
const mapVals = reactive<string[]>([])
const levelVals = reactive<string[]>([])
const manual = reactive({ phone: '', name: '', level: '' })
const manualError = ref('')

watch(
  fx,
  (d) => {
    if (!d) return
    page.value = d.page
    confirmed.value = d.confirm.checked
    mapVals.splice(0, Infinity, ...d.maps.map((m) => m.val))
    levelVals.splice(0, Infinity, ...d.levels.map((l) => l.val))
    Object.assign(manual, d.manual)
  },
  { immediate: true },
)

// Tab «مشکل‌دار» keeps only the rows whose state is not ready.
const rows = computed(() => (fx.value ? fx.value.desktop.rows.filter((r) => tab.value === 0 || r.tone !== 'ok') : []))

function runImport() {
  // API: POST /admin/customers/import/commit (confirmed level mapping, admin name goes to the audit log)
  notConnected('LegacyImportPage:runImport')
}
function downloadReport() {
  // API: GET /admin/customers/import/report (problem rows file)
  notConnected('LegacyImportPage:downloadReport')
}
function pickFile() {
  // API: POST /admin/customers/import/upload (Excel or JSON file)
  notConnected('LegacyImportPage:pickFile')
}
function addManual() {
  // C12: the shared normaliser accepts Persian/Arabic digits, spaces and +98 (same rule as the login).
  manualError.value = isIranMobile(manual.phone) ? '' : 'شماره کامل نیست.'
  levelError.value = manual.level ? '' : 'سطح احراز را انتخاب کنید.'
  if (manualError.value || levelError.value) return
  levelAsk.value = true // D28 / DS-12: every manual entry is recorded only after the admin confirms «ثبت سطح»
}
const levelError = ref('')
const levelAsk = ref(false)
const levelLabel = computed(() => {
  const o = fx.value?.levelOpts.find((x) => (typeof x === 'string' ? x : x.value) === manual.level)
  // «سطح {سطح}» of the dialog copy: drop the label's own «سطح » so it doesn't read «سطح سطح ۱»
  return (typeof o === 'object' ? o.label : (o ?? manual.level)).replace(/^سطح\s*/, '')
})
function saveManual() {
  levelAsk.value = false
  // API: POST /admin/customers/import/manual (phone, name, verification level; the admin's name goes to the history)
  notConnected('LegacyImportPage:addManual')
}
</script>

<template>
  <main v-if="fx" class="adm-page">
    <div class="head">
      <div class="head__t">
        <h1>ورود پروفایل‌های قدیمی</h1>
        <p v-if="isDesktop" class="head__d">پروفایل مشتریان سایت قبلی را با فایل Excel یا JSON یا دستی وارد کنید. فقط پروفایل و سطح احراز منتقل می‌شود. ارقام نمونه‌اند.</p>
        <span v-else class="head__m">فقط پروفایل و سطح احراز منتقل می‌شود. ارقام نمونه‌اند.</span>
      </div>
      <Button v-if="isDesktop" variant="secondary" size="sm" icon="upload" @click="pickFile">فایل دیگر</Button>
    </div>

    <section class="card card--steps">
      <ProgressSteps compact :steps="fx.steps" />
    </section>

    <div class="cols">
      <div class="col">
        <section class="card card--file">
          <div class="file">
            <span class="file__ic"><Icon name="file" :size="22" /></span>
            <div class="file__t">
              <bdi class="bx-id file__n">{{ fx.file.name }}</bdi>
              <span class="file__m">{{ isDesktop ? fx.file.metaDesktop : fx.file.metaMobile }}</span>
            </div>
            <StatusChip tone="ok" size="sm" icon="check-circle">{{ fx.file.state }}</StatusChip>
          </div>
          <div class="counts">
            <div v-for="c in fx.counts" :key="c.label" class="count">
              <b>{{ c.n }}</b>
              <StatusChip :tone="c.tone" size="sm" :icon="c.icon">{{ c.label }}</StatusChip>
            </div>
          </div>
        </section>

        <section v-if="isDesktop" class="card">
          <div class="prev-head">
            <h2>پیش‌نمایش</h2>
            <Tabs v-model:active="tab" :items="fx.previewTabs" />
          </div>
          <div class="tbl-wrap" tabindex="0" role="region" aria-label="جدول پیش‌نمایش، با اسکرول افقی">
            <table class="tbl">
              <thead>
                <tr>
                  <th>ردیف فایل</th>
                  <th>موبایل</th>
                  <th>نام</th>
                  <th>سطح قبلی</th>
                  <th>سطح در بیکسی‌شاپ</th>
                  <th>وضعیت</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in rows" :key="r.row">
                  <td class="c-row"><bdi class="bx-id">{{ r.row }}</bdi></td>
                  <td><bdi class="bx-id c-phone">{{ r.phone }}</bdi></td>
                  <td>{{ r.name }}</td>
                  <td><bdi class="bx-id c-old">{{ r.old }}</bdi></td>
                  <td class="c-level">{{ r.level }}</td>
                  <td>
                    <StatusChip :tone="r.tone" size="sm" :icon="r.icon">{{ r.state }}</StatusChip>
                    <div class="c-note">{{ r.note }}</div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <NoResults v-if="!rows.length" @clear="tab = 0" />
          <Pagination v-model:page="page" :pages="fx.pages" />
        </section>

        <section v-else class="card">
          <h2>ردیف‌های مشکل‌دار</h2>
          <div v-for="r in fx.mobile.rows" :key="r.row" class="bad">
            <div class="bad__top">
              <span class="bad__id">
                <bdi class="bx-id bad__phone">{{ r.phone }}</bdi>
                <span class="bad__meta">ردیف <bdi class="bx-id">{{ r.row }}</bdi>، {{ r.name }}</span>
              </span>
              <StatusChip :tone="r.tone" size="sm" :icon="r.icon">{{ r.state }}</StatusChip>
            </div>
            <span class="bad__note">{{ r.note }}</span>
          </div>
          <Button variant="ghost" block icon="file" @click="downloadReport">{{ fx.reportLabel }}</Button>
        </section>
      </div>

      <div class="col">
        <section v-if="isDesktop" class="card">
          <h2>نگاشت ستون‌ها</h2>
          <div v-for="(m, i) in fx.maps" :key="m.col" class="map">
            <bdi class="bx-id map__k">{{ m.col }}</bdi>
            <Icon name="chevron-left" :size="18" />
            <Select v-model:value="mapVals[i]" :options="m.opts" size="sm" :aria-label="`ستون ${m.col}`" />
          </div>
        </section>

        <section class="card">
          <h2>نگاشت سطح احراز</h2>
          <div v-for="(l, i) in fx.levels" :key="l.old" class="map">
            <bdi class="bx-id map__k">{{ l.old }}</bdi>
            <Icon name="chevron-left" :size="18" />
            <Select v-model:value="levelVals[i]" :options="fx.levelOpts" size="sm" :aria-label="`سطح ${l.old}`" />
          </div>
          <span v-if="isDesktop" class="hint">ساختار واقعی خروجی وردپرس و اعتبار مدارک قبلی منتظر تأیید فنی است.</span>
        </section>

        <Notice v-if="isDesktop" tone="warn" title="پیش از ثبت بدانید">سطح احراز فقط با تأیید شما ثبت می‌شود و نامتان در تاریخچه می‌ماند. شماره حساب‌های موجود تغییر نمی‌کند. سفارش‌ها، کیف پول و سابقه خرید منتقل نمی‌شوند.</Notice>
        <Notice v-else tone="warn" title="پیش از ثبت بدانید">سطح احراز فقط با تأیید شما ثبت می‌شود. شماره حساب‌های موجود تغییر نمی‌کند و سفارش و کیف پول منتقل نمی‌شود.</Notice>

        <section v-if="isDesktop" class="card">
          <Checkbox v-model:checked="confirmed" label="سطح‌های احراز قبلی را تأیید می‌کنم" :description="fx.confirm.by" />
          <Button variant="primary" block icon="upload" :loading="importing" :disabled="!confirmed" disabled-reason="اول سطح‌های احراز قبلی را تأیید کنید" @click="runImport">{{ fx.importLabel }}</Button>
          <Button variant="ghost" block icon="file" @click="downloadReport">{{ fx.reportLabel }}</Button>
        </section>
        <template v-else>
          <Checkbox v-model:checked="confirmed" label="سطح‌های احراز قبلی را تأیید می‌کنم" />
          <Button variant="primary" size="lg" block icon="upload" :loading="importing" :disabled="!confirmed" disabled-reason="اول سطح‌های احراز قبلی را تأیید کنید" @click="runImport">{{ fx.importLabel }}</Button>
          <Button variant="secondary" block icon="plus" :aria-expanded="manualOpen" @click="manualOpen = !manualOpen">ثبت دستی یک پروفایل</Button>
        </template>

        <section v-if="isDesktop || manualOpen" class="card">
          <h2>ثبت دستی یک پروفایل</h2>
          <TextField v-model:value="manual.phone" label="شماره موبایل" dir="ltr" :error="manualError" :input-props="{ inputmode: 'tel', autocomplete: 'off' }" />
          <TextField v-model:value="manual.name" label="نام" />
          <Select v-model:value="manual.level" label="سطح احراز" :options="fx.levelOpts" :error="levelError || undefined" @change="levelError = ''" />
          <Button variant="secondary" block icon="plus" @click="addManual">افزودن پروفایل</Button>
        </section>
      </div>
    </div>
    <ConfirmDialog v-if="levelAsk" title="سطح ثبت شود؟" confirm-label="ثبت سطح" @cancel="levelAsk = false" @confirm="saveManual">
      سطح {{ levelLabel }} با نام شما در تاریخچه ثبت می‌شود.
    </ConfirmDialog>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.head__t {
  display: flex;
  flex-direction: column;
}
h1 {
  margin: 0;
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
.head__m {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}
.head__d {
  margin: 0;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
h2 {
  margin: 0;
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.cols,
.col {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.card--steps {
  display: block;
  padding: 12px 14px;
}
.card--file {
  gap: 12px;
}
.file {
  display: flex;
  align-items: center;
  gap: 10px;
}
.file__ic {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background: var(--brand-soft);
  color: var(--brand-fg);
  flex: none;
}
.file__t {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.file__n {
  font-weight: 800;
  font-size: 13px;
}
.file__m {
  font-size: 11.5px;
  color: var(--fg-3);
}
.counts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.count {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  border-radius: 14px;
  background: var(--surface-2);
}
.count b {
  font-size: 18px;
  line-height: 28px;
  font-weight: 900;
}
.bad {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.bad__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.bad__id {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.bad__phone {
  font-weight: 800;
}
.bad__meta {
  font-size: 11.5px;
  color: var(--fg-3);
}
.bad__note {
  font-size: 12px;
  color: var(--fg-2);
}
.map {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 6px;
}
.map__k {
  padding: 10px;
  border-radius: 14px;
  background: var(--surface-2);
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hint {
  font-size: 11.5px;
  line-height: 18px;
  color: var(--fg-3);
}
.prev-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tbl-wrap {
  overflow-x: auto;
}
.tbl {
  width: 100%;
  min-width: 640px;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
  line-height: 20px;
}
.tbl th {
  text-align: start;
  padding: 8px 12px;
  background: var(--surface-2);
  color: var(--fg-2);
  font-size: 12px;
  font-weight: 800;
}
.tbl th:first-child {
  border-start-start-radius: 10px;
  border-end-start-radius: 10px;
}
.tbl th:last-child {
  border-start-end-radius: 10px;
  border-end-end-radius: 10px;
}
.tbl td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
}
.c-row {
  color: var(--fg-3);
}
.c-phone {
  font-weight: 700;
}
.c-old {
  color: var(--fg-2);
}
.c-level {
  font-weight: 700;
}
.c-note {
  font-size: 11.5px;
  color: var(--fg-3);
  margin-top: 2px;
}

@media (min-width: 1200px) {
  h1 {
    font-size: 24px;
    line-height: 36px;
  }
  .head__t {
    gap: 2px;
  }
  h2 {
    font-size: 16px;
    line-height: 26px;
  }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(300px, 1fr);
    gap: 16px;
    align-items: start;
  }
  .col {
    gap: 16px;
  }
  .card {
    padding: 16px;
    border-radius: 20px;
  }
  .card--steps {
    padding: 14px 16px;
  }
  .file {
    gap: 12px;
  }
  .file__n {
    font-size: inherit;
  }
  .file__m {
    font-size: 12px;
  }
  .counts {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }
  .count {
    padding: 12px;
    border-radius: 16px;
  }
  .count b {
    font-size: 20px;
    line-height: 30px;
  }
  .map {
    gap: 8px;
  }
  .map__k {
    padding: 10px 12px;
    font-size: 12.5px;
  }
}
</style>
