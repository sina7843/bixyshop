<script setup lang="ts">
// s5-admin-limits-levels: purchase caps and verification levels (stage5/LimitsMobile.dc.html, stage5/LimitsDesktop.dc.html). Requirement A09.
import { computed, ref, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import { Button, Checkbox, Icon, KeyValueList, Notice, RadioGroup, SegmentedControl, Select, Switch, TextField, VerificationChip } from '@/ds'
import { fixturesOn, useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-limits-levels').default>('s5-admin-limits-levels')

// Local edit state, seeded once from the screen data.
interface Form {
  rules: { on: boolean; caps: string[] }[]
  allLevel: string
  levels: { name: string; guide: string; docs: boolean[]; method: string }[]
  outage: string
  tab: string
}
const form = ref<Form>()
watchEffect(() => {
  const d = fx.value
  if (!d || form.value) return
  form.value = {
    rules: d.rules.map((r) => ({ on: d.ruleOn && r.on, caps: r.levels.map((l) => l.value) })),
    allLevel: d.allLevel,
    levels: d.levels.map((l) => ({ name: l.name, guide: l.guide, docs: l.docs.map((x) => x.on), method: l.method })),
    outage: d.outageValue,
    tab: d.levelTab,
  }
})

// Desktop shows every level card; mobile shows the one picked in the segmented control.
const shownLevels = computed(() => {
  const all = (fx.value?.levels ?? []).map((lv, i) => ({ lv, i }))
  return isDesktop.value ? all : all.filter((x) => x.lv.status === form.value?.tab)
})

const saving = ref(false)
function save() {
  // API: PUT /admin/settings/limits (the cap rules and the «احراز برای همه‌ی خریدها» rule with its level, level names/documents/review method, outage fallback).
  notConnected('LimitsLevelsPage:save')
}
function cancel() {
  // Drops local edits: the watcher reseeds the form from the loaded data.
  form.value = undefined
}
// F-UI-04 forms; API: POST /admin/settings/levels («افزودن سطح») and POST /admin/settings/levels/:id/documents
// («افزودن مدرک یا فیلد»), docs/stage-notes/BIXY-04.md. Review: ?fixture=design&open=level | document
const route = useRoute()
const q = fixturesOn ? route.query.open : undefined
const open = ref<'level' | 'document' | null>(q === 'level' || q === 'document' ? q : null)
const docFor = ref(0)
const level = ref({ name: '', single: '', total: '', method: 'manual', guide: '' })
const doc = ref({ name: '', kind: 'تصویر', required: true })
function addLevel() {
  level.value = { name: '', single: '', total: '', method: 'manual', guide: '' }
  open.value = 'level'
}
function addDocument(i: number) {
  docFor.value = i
  doc.value = { name: '', kind: 'تصویر', required: true }
  open.value = 'document'
}
function submitForm(id: string) {
  open.value = null
  notConnected(id)
}
</script>

<template>
  <main v-if="fx && form" class="adm-page">
    <div class="ll-head">
      <div class="ll-head__text">
        <h1>سقف‌ها و سطح احراز</h1>
        <p v-if="isDesktop">ورود همیشه فقط با کد یک‌بارمصرف است. احراز فقط پیش از پرداختی خواسته می‌شود که یکی از این قانون‌ها آن را بخواهد.</p>
        <p v-else>ورود فقط با کد یک‌بارمصرف است. احراز فقط پیش از پرداختی که قانونی آن را بخواهد.</p>
      </div>
      <div v-if="isDesktop" class="ll-head__actions">
        <Button variant="ghost" size="sm" @click="cancel">انصراف</Button>
        <Button variant="primary" size="sm" icon="check" :loading="saving" @click="save">ذخیره تنظیمات</Button>
      </div>
    </div>

    <Notice tone="info" title="قانون‌های مستقل">
      <template v-if="isDesktop">قانون‌ها می‌توانند هم‌زمان فعال باشند. سبدی که یکی از آن‌ها احراز بخواهد، پیش از پرداخت بالاترین سطح لازم را می‌خواهد. همه مبلغ‌ها نمونه‌اند.</template>
      <template v-else>قانون‌ها می‌توانند هم‌زمان فعال باشند. مبلغ‌ها نمونه‌اند.</template>
    </Notice>

    <div class="ll-grid">
      <section v-for="(r, ri) in fx.rules" :key="r.title" class="ll-card ll-rule" :aria-label="r.title">
        <div class="ll-rule__head">
          <span v-if="isDesktop" class="ll-rule__icon"><Icon :name="r.icon" :size="18" /></span>
          <div class="ll-rule__text">
            <b>{{ r.title }}</b>
            <span>{{ r.desc }}</span>
          </div>
          <Switch v-model:checked="form.rules[ri].on" label="فعال" :aria-label="`فعال بودن ${r.title}`" />
        </div>
        <div v-for="(l, li) in r.levels" :key="l.status" class="ll-cap">
          <span v-if="isDesktop" class="ll-cap__chip"><VerificationChip :status="l.status" size="sm" /></span>
          <div class="ll-cap__field">
            <TextField v-model:value="form.rules[ri].caps[li]" :label="l.label" suffix="تومان" :input-props="{ inputmode: 'numeric', 'aria-label': `${r.title}، ${l.label}، تومان` }" />
          </div>
        </div>
        <Select v-if="!r.levels.length" v-model:value="form.allLevel" label="سطح لازم" :options="[...fx.allLevels]" />
        <!-- D5: the account total is cumulative from sign-up and never goes down, so the window is fixed text, not a choice. -->
        <KeyValueList v-if="r.hasWindow" :items="[{ label: 'بازه محاسبه مجموع', value: 'از ابتدای عضویت' }]" />
        <span v-if="isDesktop" class="ll-foot">{{ r.foot }}</span>
      </section>
    </div>

    <div class="ll-levels-head">
      <div class="ll-levels-head__text">
        <h2>سطح‌ها و مدارک</h2>
        <span v-if="isDesktop">مدارک فعلی فرض اولیه‌اند؛ مدیریت آن‌ها را نهایی می‌کند.</span>
      </div>
      <Button @click="addLevel" :variant="isDesktop ? 'secondary' : 'ghost'" :size="isDesktop ? 'sm' : 'md'" icon="plus">افزودن سطح</Button>
    </div>
    <SegmentedControl v-if="!isDesktop" v-model:value="form.tab" :options="[...fx.levelTabs]" label="سطح" />

    <div class="ll-grid">
      <section v-for="{ lv, i } in shownLevels" :key="lv.status" class="ll-card ll-level" :aria-label="lv.name">
        <div v-if="isDesktop" class="ll-level__top">
          <VerificationChip :status="lv.status" />
          <span class="ll-level__count">{{ lv.count }}</span>
        </div>
        <TextField v-model:value="form.levels[i].name" label="نام سطح" />
        <!-- D27: each level has a guide the customer sees on the verification step. -->
        <TextField v-model:value="form.levels[i].guide" label="راهنمای این سطح" multiline :rows="3" />
        <b class="ll-level__docs">مدارک لازم</b>
        <Checkbox v-for="(d, di) in lv.docs" :key="d.label" v-model:checked="form.levels[i].docs[di]" :label="d.label" :description="d.note" />
        <Button @click="addDocument(i)" variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="plus">افزودن مدرک یا فیلد</Button>
        <Select v-model:value="form.levels[i].method" label="روش بررسی" :options="[...fx.methods]" help="سرویس خودکار بعد از اتصال سرویس احراز کار می‌کند." />
      </section>
    </div>

    <section class="ll-card ll-outage" aria-labelledby="ll-outage-h">
      <h2 id="ll-outage-h">اگر سرویس احراز در دسترس نبود</h2>
      <RadioGroup v-model:value="form.outage" name="outage" variant="card" :options="[...fx.outage]" aria-labelledby="ll-outage-h" />
      <span v-if="isDesktop" class="ll-foot ll-foot--plain">قطعی سرویس هیچ‌وقت به معنی رد هویت مشتری نیست.</span>
    </section>

    <Button v-if="!isDesktop" variant="primary" size="lg" block icon="check" :loading="saving" @click="save">ذخیره تنظیمات</Button>
  </main>
  <template v-if="fx">
    <!-- DESIGN REVIEW NEEDED: F-UI-04 level -->
    <FormDialog v-if="open === 'level'" title="سطح تازه" submit-label="ساخت سطح" @submit="submitForm('LimitsLevelsPage:ساخت سطح')" @close="open = null">
      <TextField v-model:value="level.name" label="نام سطح" required />
      <TextField v-model:value="level.single" label="سقف یک خرید (تومان)" dir="ltr" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />
      <TextField v-model:value="level.total" label="سقف مجموع خرید (تومان)" dir="ltr" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" help="از ابتدای عضویت حساب می‌شود." />
      <Select v-model:value="level.method" label="روش بررسی" :options="[...fx.methods]" />
      <TextField v-model:value="level.guide" label="راهنمای این سطح" multiline :rows="3" />
    </FormDialog>
    <!-- DESIGN REVIEW NEEDED: F-UI-04 document -->
    <FormDialog v-else-if="open === 'document'" :title="`مدرک تازه، ${fx.levels[docFor]?.name ?? ''}`" submit-label="افزودن مدرک" :width="440" @submit="submitForm('LimitsLevelsPage:افزودن مدرک')" @close="open = null">
      <TextField v-model:value="doc.name" label="نام مدرک" required />
      <Select v-model:value="doc.kind" label="نوع" :options="['تصویر', 'متن']" />
      <Switch v-model:checked="doc.required" label="اجباری" />
    </FormDialog>
  </template>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
h1 {
  margin: 0;
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
h2 {
  margin: 0;
  font-size: 16px;
  line-height: 26px;
  font-weight: 800;
}
.ll-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.ll-head__text {
  display: flex;
  flex-direction: column;
}
.ll-head__text p {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.ll-head__actions {
  display: flex;
  gap: 8px;
}
.ll-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.ll-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.ll-rule__head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.ll-rule__icon {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--brand-soft);
  color: var(--brand-fg);
  display: grid;
  place-items: center;
  flex: none;
}
.ll-rule__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
}
.ll-rule__text b {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.ll-rule__text span {
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.ll-cap {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ll-cap__chip {
  flex: 0 0 110px;
}
.ll-cap__field {
  flex-grow: 1;
  min-width: 0;
}
.ll-foot {
  font-size: 11.5px;
  line-height: 18px;
  color: var(--fg-3);
}
.ll-foot--plain {
  line-height: inherit;
}
.ll-levels-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ll-levels-head__text {
  display: flex;
  flex-direction: column;
}
.ll-levels-head__text span {
  font-size: 12px;
  color: var(--fg-3);
}
.ll-level__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ll-level__count {
  font-size: 12px;
  color: var(--fg-3);
}
.ll-level__docs {
  font-size: 13px;
  font-weight: 800;
}
.ll-outage h2 {
  font-size: 15px;
  line-height: 24px;
}

@media (min-width: 768px) {
  .ll-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (min-width: 1200px) {
  h1 {
    font-size: 24px;
    line-height: 36px;
  }
  h2 {
    font-size: 18px;
    line-height: 28px;
  }
  .ll-head__text {
    gap: 2px;
  }
  .ll-head__text p {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }
  .ll-grid {
    gap: 16px;
  }
  .ll-card {
    padding: 16px;
    border-radius: 20px;
  }
  .ll-rule {
    gap: 12px;
  }
  .ll-rule__text b {
    font-size: 16px;
    line-height: 26px;
  }
  .ll-levels-head {
    gap: 12px;
  }
  .ll-outage h2 {
    font-size: 16px;
    line-height: 26px;
  }
}
</style>
