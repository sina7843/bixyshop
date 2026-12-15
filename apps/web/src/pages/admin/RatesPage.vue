<script setup lang="ts">
// s5-admin-rates: named dollars and the price preview (stage5/RatesMobile.dc.html, stage5/RatesDesktop.dc.html). Requirement A05.
// V-01 (client voice): one toman value per named dollar; profit is set per package on the Products page.
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import { Button, Icon, KeyValueList, Notice, SegmentedControl, Select, StatusChip, Switch, TextField, formatToman } from '@/ds'
import { fixturesOn, useScreen } from '@/fixtures'
import { toLatinDigits } from '@bixyshop/shared'
import { isDesktop } from '@/lib/viewport'
import { copied, notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-rates').default>('s5-admin-rates')

// Local edit state, seeded once from the screen data.
const manual = ref<boolean[]>()
const order = ref<string>()
const pack = ref<string>()
watchEffect(() => {
  if (!fx.value) return
  manual.value ??= fx.value.dollars.map((d) => d.manual)
  order.value ??= fx.value.order
  pack.value ??= fx.value.pack
})
// API: GET /admin/rates/preview?package=... returns the calculation rows and sale price; no money maths in the browser.
const preview = computed(() => (fx.value ? fx.value.preview[(pack.value ?? fx.value.pack) as keyof typeof fx.value.preview] : undefined))

const saving = ref(false)
function save() {
  // API: PUT /admin/rates (manual flags, profit/discount order); the server re-prices every linked package.
  notConnected('RatesPage:save')
}
const refreshing = ref<number | null>(null)
function refresh(i: number) {
  // API: POST /admin/rates/dollars/:id/refresh reloads this dollar from the rate service.
  notConnected('RatesPage:refresh')
}
// F-UI-02 (a) «دلار تازه» and (b) «ویرایش نرخ» forms; API: POST /admin/rates/dollars, PUT /admin/rates/dollars/:id
// (docs/stage-notes/BIXY-03.md). Review: ?fixture=design&open=dollar | rate. The edit modal is the confirm step.
const route = useRoute()
const open = ref<'dollar' | 'rate' | null>(null)
const editing = ref(0)
const form = ref({ name: '', method: 'manual', rate: '' })
const methods = [
  { value: 'manual', label: 'دستی' },
  { value: 'service', label: 'از سرویس نرخ' },
]
// Whole toman only (Persian or Latin digits), never rounded: formatToman shows exactly what was typed.
const rateOk = computed(() => /^\d+$/.test(toLatinDigits(form.value.rate.trim())) && Number(toLatinDigits(form.value.rate)) > 0)
const rateError = computed(() => (form.value.rate.trim() && !rateOk.value ? 'نرخ را به تومان و بدون اعشار وارد کنید.' : undefined))
const dollar = computed(() => fx.value?.dollars[editing.value])

function newDollar() {
  form.value = { name: '', method: 'manual', rate: '' }
  open.value = 'dollar'
}
function editRate(i: number) {
  editing.value = i
  form.value = { name: '', method: 'manual', rate: (fx.value?.dollars[i]?.value ?? '').replace(/٬/g, '') }
  open.value = 'rate'
}
function submitForm(id: string) {
  if (form.value.method === 'manual' && !rateOk.value) return
  open.value = null
  notConnected(id)
}
if (fixturesOn && route.query.open) {
  let done = false
  watch(
    fx,
    (f) => {
      if (!f || done) return
      done = true
      if (route.query.open === 'dollar') newDollar()
      else if (route.query.open === 'rate') editRate(1)
    },
    { immediate: true },
  )
}
</script>

<template>
  <main v-if="fx && manual && preview" class="adm-page">
    <div class="rt-head">
      <div class="rt-head__text">
        <h1>نرخ و سود</h1>
        <p v-if="isDesktop">قیمت فروش هر بسته = قیمت دلاری × نرخ دلار همان بسته + سود همان بسته، بدون گرد کردن. ارقام نمونه‌اند.</p>
        <p v-else>قیمت = قیمت دلاری × نرخ دلار + سود بسته. ارقام نمونه‌اند.</p>
      </div>
      <Button v-if="isDesktop" variant="primary" size="sm" icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
    </div>

    <section class="rt-dollars" aria-labelledby="rt-dollars-h">
      <div class="rt-row">
        <h2 id="rt-dollars-h">دلارها</h2>
        <Button variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="plus" @click="newDollar">دلار تازه</Button>
      </div>
      <div class="rt-sources">
        <section v-for="(d, i) in fx.dollars" :key="d.name" class="rt-card rt-source" :aria-label="d.name">
          <div class="rt-row">
            <b class="rt-source__name">{{ d.name }}</b>
            <StatusChip :tone="d.tone" size="sm" :icon="d.icon">{{ d.state }}</StatusChip>
          </div>
          <b class="rt-source__value">{{ d.value }} <span>{{ d.unit }}</span></b>
          <span class="rt-source__linked">{{ d.linked }} بسته به این دلار وصل است</span>
          <Switch
            v-model:checked="manual[i]"
            label="نرخ دستی"
            :description="manual[i] ? 'روشن: نرخ را هر روز خودتان وارد می‌کنید' : 'خاموش: از سرویس نرخ'"
          />
          <Button v-if="manual[i]" variant="ghost" size="sm" icon="edit" @click="editRate(i)">ویرایش نرخ</Button>
          <Button v-else variant="ghost" size="sm" icon="refresh" :loading="refreshing === i" @click="refresh(i)">به‌روزرسانی از سرویس</Button>
        </section>
      </div>
    </section>

    <div class="rt-mid">
      <section class="rt-card rt-groups" aria-label="سود بسته‌ها">
        <Notice tone="info">
          سود هر بسته در صفحه‌ی همان بسته تعیین می‌شود.
          <template #action><Button variant="ghost" size="sm" icon-end="chevron-left" to="/admin/products">محصولات</Button></template>
        </Notice>
        <Select v-if="isDesktop" v-model:value="order" label="ترتیب سود و تخفیف" :options="[...fx.orders]" />
      </section>

      <section class="rt-card rt-preview" aria-labelledby="rt-preview-h">
        <h2 id="rt-preview-h">پیش‌نمایش قیمت</h2>
        <Select v-model:value="pack" label="بسته" :options="[...fx.packs]" />
        <KeyValueList @copy="copied" :items="[...preview.calc]" />
        <div class="rt-sale">
          <span>قیمت فروش</span>
          <b>{{ formatToman(preview.salePrice) }} <span>تومان</span></b>
        </div>
        <span v-if="isDesktop" class="rt-preview__note">اگر قیمت بسته‌ای که در سبد مشتری است عوض شود، پیش از پرداخت «قیمت به‌روز شد» به او نشان داده می‌شود.</span>
      </section>
    </div>

    <section v-if="isDesktop" class="rt-card rt-log" aria-labelledby="rt-log-h">
      <h2 id="rt-log-h">آخرین تغییرها</h2>
      <div v-for="l in fx.log" :key="l.text" class="rt-log__row">
        <Icon :name="l.icon" :size="18" />
        <span class="rt-log__text">{{ l.text }}</span>
        <span class="rt-log__meta">{{ l.meta }}</span>
      </div>
    </section>

    <Button v-if="!isDesktop" variant="primary" size="lg" block icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
  </main>
  <template v-if="fx">
    <!-- DESIGN REVIEW NEEDED: F-UI-02 (a) new dollar -->
    <FormDialog v-if="open === 'dollar'" title="دلار تازه" submit-label="ساخت دلار" @submit="submitForm('RatesPage:ساخت دلار')" @close="open = null">
      <TextField v-model:value="form.name" label="نام دلار" placeholder="دلار پابجی" required />
      <div class="rt-field">
        <span class="rt-field__label" aria-hidden="true">روش به‌روزرسانی</span>
        <SegmentedControl v-model:value="form.method" :options="methods" label="روش به‌روزرسانی" />
      </div>
      <template v-if="form.method === 'manual'">
        <TextField v-model:value="form.rate" label="نرخ امروز (تومان)" dir="ltr" required :error="rateError" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />
        <p v-if="rateOk" class="rt-live" aria-live="polite">هر ۱ دلار = {{ formatToman(form.rate) }} تومان</p>
      </template>
      <p v-else class="rt-live">نرخ این دلار هر بار از سرویس نرخ خوانده می‌شود.</p>
    </FormDialog>
    <!-- DESIGN REVIEW NEEDED: F-UI-02 (b) edit rate -->
    <FormDialog v-else-if="open === 'rate' && dollar" :title="`ویرایش نرخ ${dollar.name}`" submit-label="ذخیره نرخ" :width="440" @submit="submitForm('RatesPage:ذخیره نرخ')" @close="open = null">
      <TextField v-model:value="form.rate" label="نرخ امروز (تومان)" dir="ltr" required :error="rateError" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />
      <p v-if="rateOk" class="rt-live" aria-live="polite">هر ۱ دلار = {{ formatToman(form.rate) }} تومان</p>
      <Notice tone="warn">با ذخیره، قیمت {{ dollar.linked }} بسته‌ی وابسته عوض می‌شود.</Notice>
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
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.rt-head,
.rt-head__text {
  display: flex;
  flex-direction: column;
}
.rt-head p {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.rt-sources,
.rt-mid {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.rt-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.rt-preview {
  gap: 10px;
}
.rt-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rt-source__name {
  font-size: 14px;
  font-weight: 800;
}
.rt-source__value {
  font-size: 18px;
  font-weight: 900;
}
.rt-source__value span {
  font-size: 11px;
  font-weight: 500;
  color: var(--fg-3);
}
.rt-source__linked {
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.rt-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rt-field__label {
  font-size: 13px;
  line-height: 20px;
  font-weight: 700;
}
.rt-live {
  margin: 0;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.rt-dollars {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rt-sale {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 12px;
  border-radius: 14px;
  background: var(--brand-soft);
}
.rt-sale > span {
  font-size: 13px;
  font-weight: 700;
  color: var(--brand-fg);
}
.rt-sale b {
  font-size: 18px;
  font-weight: 900;
}
.rt-sale b span {
  font-size: 11px;
  font-weight: 500;
  color: var(--fg-3);
}

@media (min-width: 1200px) {
  h1 {
    font-size: 24px;
    line-height: 36px;
  }
  h2 {
    font-size: 16px;
    line-height: 26px;
  }
  .rt-head {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
  }
  .rt-head__text {
    gap: 2px;
  }
  .rt-head p {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }
  .rt-sources {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .rt-mid {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }
  .rt-card {
    gap: 10px;
    padding: 16px;
    border-radius: 20px;
  }
  .rt-log {
    gap: 8px;
  }
  .rt-source__name {
    font-size: 15px;
    line-height: 24px;
  }
  .rt-source__value {
    font-size: 22px;
    line-height: 34px;
  }
  .rt-source__value span {
    font-size: 12px;
  }
  .rt-sale b {
    font-size: 20px;
  }
  .rt-sale b span {
    font-size: 12px;
  }
  .rt-preview__note {
    font-size: 11.5px;
    line-height: 18px;
    color: var(--fg-3);
  }
  .rt-log__row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
    font-size: 13px;
  }
  .rt-log__text {
    flex-grow: 1;
  }
  .rt-log__meta {
    font-size: 12px;
    color: var(--fg-3);
  }
}
</style>
