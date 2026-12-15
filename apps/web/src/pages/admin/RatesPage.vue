<script setup lang="ts">
// s5-admin-rates: named dollars and the price preview (stage5/RatesMobile.dc.html, stage5/RatesDesktop.dc.html). Requirement A05.
// V-01 (client voice): one rate per named dollar; profit is set per package. BIXY-03: real dollars, versions,
// preview of affected packages, second approval for large changes and the change log come from the API.
import { computed, ref, shallowRef, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import { Button, Icon, KeyValueList, Notice, SegmentedControl, Select, StatusChip, Switch, TextField, formatToman } from '@/ds'
import { fixturesOn, useScreen } from '@/fixtures'
import { PRICE_STEP_FA, PRICING_ERROR_FA, RATE_STATUS_FA, toLatinDigits, type RatePreview, type RateVersionDto } from '@bixyshop/shared'
import { isDesktop } from '@/lib/viewport'
import { copied, toast } from '@/lib/toast'
import { ApiError, api, errorMessage } from '@/lib/api'
import { irrToTomanString } from '@/lib/admin-catalog'
import { bpText, faDateTime, irrToTomanText, type PackagePricing, type RatesResponse } from '@/lib/pricing'

type Fixture = typeof import('@/fixtures/screens/s5-admin-rates').default
type Calc = { calc: { label: string; value: string; ltr?: boolean }[]; salePrice: number | string | null }
type Screen = Omit<Fixture, 'preview' | 'packs' | 'pack' | 'log' | 'dollars'> & {
  dollars: { name: string; value: string; unit: string; state: string; tone: 'ok' | 'warn' | 'err'; icon: string; manual: boolean; linked: string; id?: string }[]
  pack: string
  packs: { value: string; label: string }[]
  preview: Record<string, Calc>
  log: { icon: string; text: string; meta: string }[]
  live?: { rates: RatesResponse; pending: (RateVersionDto & { seriesName: string })[] }
}

// BIXY-03 loader: maps GET /api/admin/rates (+ the packages that depend on each dollar) onto the board's shape.
async function load(): Promise<Screen> {
  const rates = await api<RatesResponse>('/api/admin/rates')
  const previews = await Promise.all(
    rates.series.filter((s) => s.current).map((s) => api<{ preview: RatePreview }>('/api/admin/exchange-rates/preview', { method: 'POST', body: { seriesId: s.id, rateIrr: s.current!.rateIrr } })),
  )
  const packs = previews.flatMap((x) => x.preview.rows).map((r) => ({ value: r.packageId, label: `${r.label}، ${r.gameName}` }))
  return {
    dollars: rates.series.map((s) => ({
      id: s.id,
      name: s.name,
      value: s.current ? irrToTomanText(s.current.rateIrr) : '—',
      unit: 'تومان',
      state: s.paused ? 'به‌روز نشده؛ فروش بسته‌ها متوقف' : s.stale ? 'به‌روز نشده' : `${faDateTime(s.current?.publishedAt)}${s.current?.proposedByName ? `، ${s.current.proposedByName}` : ''}`,
      tone: s.paused ? 'err' : s.stale ? 'warn' : 'ok',
      icon: s.stale ? 'alert' : 'check',
      manual: s.method === 'manual',
      linked: s.linkedPackages.toLocaleString('fa-IR'),
    })),
    order: 'profit',
    orders: [
      { value: 'profit', label: 'اول سود بسته، بعد تخفیف' },
      { value: 'discount', label: 'اول تخفیف، بعد سود بسته' },
    ],
    pack: packs[0]?.value ?? '',
    packs,
    preview: {},
    log: rates.log.map((v) => ({
      icon: v.status === 'published' ? 'edit' : v.status === 'rejected' ? 'alert' : 'clock',
      text: `${v.seriesName}: ${irrToTomanText(v.rateIrr)} تومان، ${RATE_STATUS_FA[v.status]}${v.publication ? `؛ قیمت ${v.publication.changed.toLocaleString('fa-IR')} بسته عوض شد` : ''}${v.rollbackOf ? ' (بازگشت به نسخه‌ی قبلی)' : ''}`,
      meta: `${v.proposedByName ?? '—'}، ${faDateTime(v.createdAt)}`,
    })),
    live: { rates, pending: rates.series.flatMap((s) => s.pending.map((p) => ({ ...p, seriesName: s.name }))) },
  } as Screen
}
const { data: fx, state: screen, retry } = useScreen<Screen>('s5-admin-rates', { load })
const live = computed(() => fx.value?.live)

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
// Live: the calculation rows of the chosen package come from the server (no money maths in the browser).
const liveCalc = shallowRef<Record<string, Calc>>({})
watch([pack, live], async ([id, l]) => {
  if (!l || !id || liveCalc.value[id]) return
  try {
    const r = await api<PackagePricing>(`/api/admin/pricing/packages/${id}`)
    const ev = r.evaluation
    const calc = (ev?.steps ?? []).filter((x) => x.key !== 'price').map((x) => ({ label: (PRICE_STEP_FA[x.key] ?? x.key).replace('(ریال)', '(تومان)'), value: irrToTomanText(x.irr) }))
    if (ev?.error) calc.push({ label: 'وضعیت', value: PRICING_ERROR_FA[ev.error] })
    liveCalc.value = { ...liveCalc.value, [id]: { calc, salePrice: r.priceIrr ? irrToTomanString(r.priceIrr) : null } }
  } catch (e) {
    toast(errorMessage(e), 'err')
  }
}, { immediate: true })
const emptyCalc: Calc = { calc: [], salePrice: null }
const preview = computed<Calc | undefined>(() => {
  if (!fx.value) return undefined
  if (live.value) return liveCalc.value[pack.value ?? ''] ?? emptyCalc
  return fx.value.preview[(pack.value ?? fx.value.pack) as keyof typeof fx.value.preview]
})

const saving = ref(false)
function save() {
  // Each dollar's rate is published on its own («ویرایش نرخ»); a rate service and the profit/discount order are not built.
  toast('نرخ هر دلار با «ویرایش نرخ» منتشر می‌شود. دلار سرویسی و ترتیب سود و تخفیف هنوز فعال نیستند.', 'info')
}
const refreshing = ref<number | null>(null)
function refresh(_i: number) {
  toast('سرویس نرخ هنوز انتخاب و وصل نشده است؛ نرخ را دستی وارد کنید.', 'info')
}
// F-UI-02 (a) «دلار تازه» and (b) «ویرایش نرخ» forms. Review: ?fixture=design&open=dollar | rate. The edit modal is
// the confirm step: live, it shows the server preview (affected packages, big moves, margin stops, second approval).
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
const rateIrr = () => (BigInt(toLatinDigits(form.value.rate.trim())) * 10n).toString()

function newDollar() {
  form.value = { name: '', method: 'manual', rate: '' }
  open.value = 'dollar'
}
function editRate(i: number) {
  editing.value = i
  form.value = { name: '', method: 'manual', rate: toLatinDigits(fx.value?.dollars[i]?.value ?? '').replace(/[٬,]/g, '').replace(/٫.*/, '') }
  open.value = 'rate'
}

const ratePreview = shallowRef<RatePreview | null>(null)
let previewTimer: ReturnType<typeof setTimeout> | undefined
watch([() => form.value.rate, open], () => {
  ratePreview.value = null
  clearTimeout(previewTimer)
  const sid = dollar.value?.id
  if (!live.value || open.value !== 'rate' || !rateOk.value || !sid) return
  previewTimer = setTimeout(async () => {
    try {
      ratePreview.value = (await api<{ preview: RatePreview }>('/api/admin/exchange-rates/preview', { method: 'POST', body: { seriesId: sid, rateIrr: rateIrr() } })).preview
    } catch {
      ratePreview.value = null
    }
  }, 350)
})

const REASON_FA: Record<string, string> = {
  RATE_SERVICE_NOT_CONFIGURED: 'سرویس نرخ هنوز انتخاب و وصل نشده است؛ فعلاً فقط دلار دستی ساخته می‌شود.',
  NAME_TAKEN: 'این نام دلار قبلاً ثبت شده است.',
}
const failed = (e: unknown) => toast((e instanceof ApiError && REASON_FA[(e.details as { reason?: string } | undefined)?.reason ?? '']) || errorMessage(e), 'err')

async function submitForm(_id: string) {
  if (form.value.method === 'manual' && !rateOk.value) return
  if (!live.value) {
    open.value = null
    return toast('این بخش هنوز به سرور وصل نشده است.', 'info')
  }
  saving.value = true
  try {
    if (open.value === 'dollar') {
      await api('/api/admin/rates/dollars', { method: 'POST', body: { name: form.value.name, method: form.value.method, ...(form.value.method === 'manual' ? { rateIrr: rateIrr() } : {}) } })
      toast('دلار تازه ساخته شد.')
    } else {
      const r = await api<{ version: RateVersionDto; publication: { changed: number; blocked: number } | null }>('/api/admin/exchange-rates/publish', { method: 'POST', body: { seriesId: dollar.value!.id, rateIrr: rateIrr(), reason: 'ویرایش نرخ روزانه' } })
      toast(
        r.version.status === 'pending_approval'
          ? 'تغییر نرخ بزرگ است؛ بعد از تأیید یک همکار دیگر منتشر می‌شود.'
          : `نرخ منتشر شد؛ قیمت ${(r.publication?.changed ?? 0).toLocaleString('fa-IR')} بسته عوض شد${r.publication?.blocked ? ` و ${r.publication.blocked.toLocaleString('fa-IR')} بسته بدون قیمت ماند` : ''}.`,
      )
    }
    open.value = null
    liveCalc.value = {}
    manual.value = order.value = pack.value = undefined
    await retry()
  } catch (e) {
    failed(e)
  } finally {
    saving.value = false
  }
}

async function decideRate(v: RateVersionDto, decision: 'approved' | 'rejected') {
  try {
    await api(`/api/admin/exchange-rates/versions/${v.id}/decision`, { method: 'POST', body: { decision } })
    toast(decision === 'approved' ? 'تغییر نرخ تأیید شد.' : 'تغییر نرخ رد شد.')
    liveCalc.value = {}
    manual.value = order.value = pack.value = undefined
    await retry()
  } catch (e) {
    failed(e)
  }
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
        <p v-if="live">قیمت فروش هر بسته = قیمت دلاری × نرخ دلار همان بسته × (۱ + درصد سود) + سود ثابت، به تومان کامل. نرخ‌ها ریال به ازای ۱ دلارند و به تومان نمایش داده می‌شوند.</p>
        <p v-else-if="isDesktop">قیمت فروش هر بسته = قیمت دلاری × نرخ دلار همان بسته + سود همان بسته، بدون گرد کردن. ارقام نمونه‌اند.</p>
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
            :disabled="!!live"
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
        <p v-if="live && !fx.packs.length" class="rt-live">هنوز بسته‌ای به دلارها وصل نیست.</p>
        <Select v-else v-model:value="pack" label="بسته" :options="[...fx.packs]" />
        <KeyValueList @copy="copied" :items="[...preview.calc]" />
        <div class="rt-sale">
          <span>قیمت فروش</span>
          <b>{{ preview.salePrice == null ? '—' : formatToman(preview.salePrice) }} <span>تومان</span></b>
        </div>
        <Button v-if="live && pack" variant="ghost" size="sm" icon-end="chevron-left" :to="{ name: 'admin-package-pricing', params: { packageId: pack } }">قاعده‌ی قیمت این بسته</Button>
        <span v-if="isDesktop" class="rt-preview__note">اگر قیمت بسته‌ای که در سبد مشتری است عوض شود، پیش از پرداخت «قیمت به‌روز شد» به او نشان داده می‌شود.</span>
      </section>
    </div>

    <!-- DESIGN REVIEW NEEDED: BIXY-03 second approval of large rate changes -->
    <section v-if="live?.pending.length" class="rt-card" aria-labelledby="rt-pending-h">
      <h2 id="rt-pending-h">در انتظار تأیید یا زمان انتشار</h2>
      <div v-for="v in live.pending" :key="v.id" class="rt-pending">
        <span>{{ v.seriesName }}: {{ irrToTomanText(v.rateIrr) }} تومان، {{ RATE_STATUS_FA[v.status] }}{{ v.effectiveAt ? `، ${faDateTime(v.effectiveAt)}` : '' }} ({{ v.proposedByName ?? '—' }})</span>
        <span v-if="v.status === 'pending_approval'" class="rt-pending__acts">
          <Button variant="primary" size="sm" @click="decideRate(v, 'approved')">تأیید</Button>
          <Button variant="ghost" size="sm" @click="decideRate(v, 'rejected')">رد</Button>
        </span>
      </div>
      <span class="rt-live">کسی که تغییر را ثبت کرده نمی‌تواند خودش آن را تأیید کند.</span>
    </section>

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
      <div v-if="live && ratePreview" class="rt-live" aria-live="polite">
        <span v-if="ratePreview.changeBp !== null">تغییر نرخ: {{ bpText(ratePreview.changeBp) }}. </span>
        <span>{{ ratePreview.rows.filter((r) => r.oldIrr !== r.newIrr).length.toLocaleString('fa-IR') }} بسته قیمت تازه می‌گیرد</span>
        <span v-if="ratePreview.largeChanges">، {{ ratePreview.largeChanges.toLocaleString('fa-IR') }} بسته بیش از ۱۰٪ جابه‌جا می‌شود</span>
        <span v-if="ratePreview.rows.some((r) => r.error)">، {{ ratePreview.rows.filter((r) => r.error).length.toLocaleString('fa-IR') }} بسته بدون قیمت می‌ماند و فروخته نمی‌شود</span>.
        <Notice v-if="ratePreview.requiresApproval" tone="info">این تغییر بزرگ است و بعد از تأیید یک همکار دیگر منتشر می‌شود.</Notice>
      </div>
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
.rt-pending {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
}
.rt-pending__acts {
  display: flex;
  gap: 8px;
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
