<script setup lang="ts">
// BIXY-03: one package's pricing (PRD §6.5): effective rule, server simulation, a new rule version for the package
// or the game default, temporary manual override with expiry, below-floor approval, rule and price history.
// Not designed: built from DS components. The server computes every amount; the browser only formats.
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Breadcrumb, Button, ConfirmDialog, KeyValueList, Notice, SegmentedControl, Select, StatusChip, TextField } from '@/ds'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import {
  FORMULA_TEMPLATES,
  FORMULA_TEMPLATE_FA,
  PRICE_STEP_FA,
  PRICING_ERROR_FA,
  PRICING_MODES,
  PRICING_MODE_FA,
  type FormulaTemplate,
  type PriceEvaluation,
  type PricingError,
  type PricingMode,
} from '@bixyshop/shared'
import { ApiError, api, errorMessage } from '@/lib/api'
import { tomanToIrr, type AdminGame, type AdminPackage } from '@/lib/admin-catalog'
import { PUBLICATION_KIND_FA, bpText, bpToPercent, faDateTime, irrToTomanInput, irrToTomanText, percentToBp, type PackagePricing, type RatesResponse, type RuleDto } from '@/lib/pricing'
import { can } from '@/lib/session'
import { toast } from '@/lib/toast'

interface Data { pricing: PackagePricing; game: AdminGame | null; pkg: AdminPackage | null; rates: RatesResponse }
const route = useRoute()
const id = computed(() => String(route.params.packageId))
async function load(): Promise<Data> {
  const [pricing, rates] = await Promise.all([api<PackagePricing>(`/api/admin/pricing/packages/${encodeURIComponent(id.value)}`), api<RatesResponse>('/api/admin/rates')])
  // Package and game names come from the catalog API, which needs `edit`; a pricing manager without it sees ids only.
  const cat = can('edit') ? await api<{ game: AdminGame; package: AdminPackage }>(`/api/admin/packages/${encodeURIComponent(id.value)}`).catch(() => null) : null
  return { pricing, rates, game: cat?.game ?? null, pkg: cat?.package ?? null }
}
const { data, state, retry } = useScreen<Data>('admin-package-pricing', { load })
const p = computed(() => data.value?.pricing)
const title = computed(() => (data.value?.pkg ? `${data.value.pkg.label} ${data.value.pkg.unitName}، ${data.value.game?.nameEn ?? ''}` : 'قیمت‌گذاری بسته'))
const crumbs = computed(() => [{ label: 'نرخ و سود', to: { name: 'admin-rates' } }, title.value])
const effective = computed(() => p.value?.rules.find((r) => r.id === p.value?.effectiveRuleId) ?? null)
const dollarName = (sid: string | null) => data.value?.rates.series.find((s) => s.id === sid)?.name ?? '—'
const errorFa = (e: PricingError | 'NO_RULE' | null) => (e === 'NO_RULE' ? 'قاعده‌ای برای این بسته نیست.' : e ? PRICING_ERROR_FA[e] : '')

const stepsOf = (ev: PriceEvaluation | null | undefined) => (ev?.steps ?? []).map((s) => ({ label: (PRICE_STEP_FA[s.key] ?? s.key).replace('(ریال)', '(تومان)'), value: irrToTomanText(s.irr) }))

// ---- editor -------------------------------------------------------------------------------------------
const SCOPES = [
  { value: 'package', label: 'فقط این بسته' },
  { value: 'game', label: 'پیش‌فرض بازی' },
]
const MODE_OPTIONS = PRICING_MODES.map((m) => ({ value: m, label: PRICING_MODE_FA[m] }))
const TEMPLATE_OPTIONS = FORMULA_TEMPLATES.map((t) => ({ value: t, label: FORMULA_TEMPLATE_FA[t] }))
const ROUNDING = [
  { value: 'half_up', label: 'نزدیک‌ترین (نیم به بالا)' },
  { value: 'up', label: 'همیشه به بالا' },
]
const empty = () => ({
  scope: 'package',
  mode: 'FX_BASED' as PricingMode,
  template: 'fx_markup_min_profit' as FormulaTemplate,
  fxSeriesId: '',
  markup: '',
  margin: '',
  paymentFee: '',
  allocated: '',
  fixedFee: '',
  minProfit: '',
  price: '',
  cost: '',
  min: '',
  max: '',
  floor: '',
  step: '1',
  rounding: 'half_up',
  expires: '',
  reason: '',
})
const f = ref(empty())
/** Starts the form from the effective rule (a new version is always a new row). */
function fromRule(r: RuleDto | null) {
  const x = empty()
  if (r) {
    const q = r.params
    Object.assign(x, {
      scope: r.scope,
      mode: r.mode,
      template: (q.template as FormulaTemplate) ?? x.template,
      fxSeriesId: r.fxSeriesId ?? '',
      markup: bpToPercent(q.markupBp),
      margin: bpToPercent(q.targetMarginBp),
      paymentFee: bpToPercent(q.paymentFeeBp),
      allocated: irrToTomanInput(q.allocatedCostIrr),
      fixedFee: irrToTomanInput(q.fixedFeeIrr),
      minProfit: irrToTomanInput(q.minProfitIrr),
      price: irrToTomanInput(q.priceIrr),
      cost: irrToTomanInput(q.costIrr),
      min: irrToTomanInput(q.minPriceIrr),
      max: irrToTomanInput(q.maxPriceIrr),
      floor: bpToPercent(q.floorMarginBp),
      step: typeof q.roundingIncrementIrr === 'number' ? String(q.roundingIncrementIrr / 10) : '1',
      rounding: (q.rounding as string) ?? 'half_up',
    })
  }
  x.fxSeriesId ||= data.value?.rates.series[0]?.id ?? ''
  f.value = x
}
watch(data, (d) => d && fromRule(effective.value), { immediate: true })

const usesDollar = computed(() => f.value.mode === 'FX_BASED' || f.value.mode === 'BULK_COST' || (f.value.mode === 'CUSTOM_FORMULA' && f.value.template === 'fx_markup_min_profit'))
const dollarOptions = computed(() => [...(f.value.mode === 'BULK_COST' ? [{ value: '', label: 'بدون دلار (فقط خرید ریالی)' }] : []), ...(data.value?.rates.series ?? []).map((s) => ({ value: s.id, label: s.name }))])

const errors = ref<Record<string, string | undefined>>({})
/** Builds the API body; null (with field errors) when an input is not a number in its labelled unit. */
function body(): { mode: PricingMode; fxSeriesId: string | null; params: Record<string, unknown> } | null {
  const x = f.value
  const e: Record<string, string | undefined> = {}
  const pct = (k: keyof typeof x, required = false) => {
    if (!String(x[k]).trim() && !required) return undefined
    const v = percentToBp(String(x[k]))
    if (v === null) e[k] = 'درصد را با عدد و حداکثر دو رقم اعشار بنویسید.'
    return v ?? undefined
  }
  const toman = (k: keyof typeof x, required = false) => {
    if (!String(x[k]).trim()) {
      if (required) e[k] = 'این مبلغ را به تومان بنویسید.'
      return undefined
    }
    const v = tomanToIrr(String(x[k]))
    if (v === null) e[k] = 'مبلغ را به تومان و بدون اعشار بنویسید.'
    return v ?? undefined
  }
  const step = toman('step') ?? '10'
  const params: Record<string, unknown> = {
    roundingIncrementIrr: Number(step),
    rounding: x.rounding,
    minPriceIrr: toman('min') ?? null,
    maxPriceIrr: toman('max') ?? null,
    floorMarginBp: pct('floor') ?? 0,
  }
  if (x.mode === 'FX_BASED') Object.assign(params, { markupBp: pct('markup') ?? 0, fixedFeeIrr: toman('fixedFee') ?? '0' })
  else if (x.mode === 'BULK_COST') Object.assign(params, { targetMarginBp: pct('margin', true) ?? 0, paymentFeeBp: pct('paymentFee') ?? 0, allocatedCostIrr: toman('allocated') ?? '0', fixedFeeIrr: toman('fixedFee') ?? '0' })
  else if (x.mode === 'FIXED_IRR') Object.assign(params, { priceIrr: toman('price', true), costIrr: toman('cost') ?? null })
  else if (x.template === 'fx_markup_min_profit') Object.assign(params, { template: x.template, markupBp: pct('markup') ?? 0, minProfitIrr: toman('minProfit') ?? '0', fixedFeeIrr: toman('fixedFee') ?? '0' })
  else Object.assign(params, { template: x.template, costIrr: toman('cost', true), markupBp: pct('markup') ?? 0, fixedFeeIrr: toman('fixedFee') ?? '0' })
  errors.value = e
  if (Object.values(e).some(Boolean)) return null
  return { mode: x.mode, fxSeriesId: usesDollar.value && x.fxSeriesId ? x.fxSeriesId : null, params }
}

const sim = ref<PriceEvaluation | null>(null)
const busy = ref(false)
async function simulate() {
  const b = body()
  if (!b) return
  busy.value = true
  try {
    sim.value = (await api<{ evaluation: PriceEvaluation }>('/api/admin/pricing/simulate', { method: 'POST', body: { packageId: id.value, ...b } })).evaluation
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    busy.value = false
  }
}

const belowFloor = ref(false)
async function save(allowBelowFloor = false) {
  const b = body()
  errors.value.reason = f.value.reason.trim() ? undefined : 'دلیل تغییر را بنویسید.'
  if (!b || errors.value.reason) return
  const scope = f.value.scope === 'game' ? `games/${p.value!.gameId}` : `packages/${id.value}`
  const expiresAt = f.value.scope === 'package' && f.value.expires ? new Date(f.value.expires).toISOString() : null
  busy.value = true
  try {
    const r = await api<{ rule: RuleDto }>(`/api/admin/pricing/${scope}/rule`, { method: 'PUT', body: { ...b, reason: f.value.reason, expiresAt, allowBelowFloor } })
    toast(r.rule.status === 'active' ? 'قاعده‌ی تازه ذخیره و قیمت دوباره حساب شد.' : 'قاعده برای تأیید نفر دوم فرستاده شد؛ تا تأیید، قیمت فعلی می‌ماند.')
    sim.value = null
    await retry()
  } catch (e) {
    if (e instanceof ApiError && e.errorCode === 'MARGIN_FLOOR') belowFloor.value = true
    else if (e instanceof ApiError && e.errorCode === 'PRICING_INVALID') {
      const d = e.details as { error?: PricingError; packages?: { evaluation: PriceEvaluation }[] } | undefined
      const why = d?.error ?? d?.packages?.[0]?.evaluation.error
      toast(`${e.messageFa} ${why ? PRICING_ERROR_FA[why] : ''}`, 'err')
    } else toast(errorMessage(e), 'err')
  } finally {
    busy.value = false
  }
}

const deciding = ref<{ rule: RuleDto; decision: 'approved' | 'rejected' } | null>(null)
async function decide() {
  const d = deciding.value!
  deciding.value = null
  try {
    await api(`/api/admin/pricing/rules/${d.rule.id}/decision`, { method: 'POST', body: { decision: d.decision } })
    toast(d.decision === 'approved' ? 'قاعده تأیید شد و قیمت دوباره حساب شد.' : 'قاعده رد شد.')
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  }
}
const STATUS_FA = { active: 'فعال', pending_approval: 'در انتظار تأیید نفر دوم', rejected: 'ردشده' } as const
const STATUS_TONE = { active: 'ok', pending_approval: 'warn', rejected: 'neutral' } as const
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: BIXY-03 package pricing (rule editor, simulation, history) -->
  <main v-if="data && p" class="adm-page pp">
    <div class="pp__head">
      <Breadcrumb :items="crumbs" />
      <h1 class="pp__h1"><bdi dir="auto">{{ title }}</bdi></h1>
    </div>

    <section class="pp__card" aria-labelledby="pp-now">
      <div class="pp__row">
        <h2 id="pp-now" class="pp__h2">قیمت فعلی</h2>
        <StatusChip :tone="p.priceIrr ? 'ok' : 'warn'" size="sm">{{ p.priceIrr ? `${irrToTomanText(p.priceIrr)} تومان` : 'بدون قیمت' }}</StatusChip>
      </div>
      <dl class="pp__facts">
        <div><dt>قاعده</dt><dd>{{ effective ? `${PRICING_MODE_FA[effective.mode]}، نسخه‌ی ${effective.version.toLocaleString('fa-IR')} (${effective.scope === 'package' ? 'این بسته' : 'پیش‌فرض بازی'})` : 'قاعده‌ای ثبت نشده است' }}</dd></div>
        <div><dt>دلار</dt><dd>{{ effective?.fxSeriesId ? dollarName(effective.fxSeriesId) : 'وابسته به نرخ دلار نیست' }}<template v-if="p.rate">، هر ۱ دلار = {{ irrToTomanText(p.rate.rateIrr) }} تومان</template></dd></div>
        <div><dt>حاشیه‌ی سود از قیمت فروش</dt><dd>{{ bpText(p.evaluation?.marginBp) }}</dd></div>
        <div v-if="p.usdCents"><dt>قیمت دلاری مرجع</dt><dd><bdi dir="ltr">${{ (Number(p.usdCents) / 100).toFixed(2) }}</bdi></dd></div>
        <div v-if="effective?.expiresAt"><dt>پایان قیمت دستی</dt><dd>{{ faDateTime(effective.expiresAt) }}</dd></div>
      </dl>
      <Notice v-if="p.evaluation?.error" tone="warn">{{ errorFa(p.evaluation.error) }}</Notice>
      <KeyValueList v-if="p.evaluation?.steps.length" :items="stepsOf(p.evaluation)" />
    </section>

    <section v-if="can('rates')" class="pp__card" aria-labelledby="pp-edit">
      <h2 id="pp-edit" class="pp__h2">قاعده‌ی تازه</h2>
      <p class="pp__hint">هر ذخیره یک نسخه‌ی تازه می‌سازد؛ نسخه‌های قبلی و قیمت‌های گذشته عوض نمی‌شوند.</p>
      <div class="pp__field">
        <span class="pp__label" aria-hidden="true">دامنه</span>
        <SegmentedControl v-model:value="f.scope" :options="SCOPES" label="دامنه" />
      </div>
      <Select v-model:value="f.mode" label="روش قیمت" :options="MODE_OPTIONS" />
      <Select v-if="f.mode === 'CUSTOM_FORMULA'" v-model:value="f.template" label="فرمول آماده" :options="TEMPLATE_OPTIONS" />
      <Select v-if="usesDollar" v-model:value="f.fxSeriesId" label="دلار (نرخ ریال به ازای ۱ دلار)" :options="dollarOptions" />

      <div class="pp__pair">
        <template v-if="f.mode === 'FX_BASED' || (f.mode === 'CUSTOM_FORMULA')">
          <TextField v-model:value="f.markup" label="درصد سود روی هزینه (٪)" dir="ltr" suffix="٪" :error="errors.markup" help="درصدی از هزینه؛ با حاشیه‌ی سود از قیمت فروش فرق دارد." />
        </template>
        <template v-if="f.mode === 'BULK_COST'">
          <TextField v-model:value="f.margin" label="حاشیه‌ی سود از قیمت فروش (٪)" dir="ltr" suffix="٪" required :error="errors.margin" help="درصدی از قیمت فروش، نه از هزینه." />
          <TextField v-model:value="f.paymentFee" label="کارمزد درگاه (٪ از قیمت فروش)" dir="ltr" suffix="٪" :error="errors.paymentFee" />
          <TextField v-model:value="f.allocated" label="هزینه‌ی سربار هر واحد (تومان)" dir="ltr" :error="errors.allocated" />
        </template>
        <template v-if="f.mode === 'FIXED_IRR'">
          <TextField v-model:value="f.price" label="قیمت فروش (تومان)" dir="ltr" required :error="errors.price" />
          <TextField v-model:value="f.cost" label="هزینه‌ی تمام‌شده برای برآورد سود (تومان، اختیاری)" dir="ltr" :error="errors.cost" />
        </template>
        <TextField v-if="f.mode === 'CUSTOM_FORMULA' && f.template === 'irr_cost_markup'" v-model:value="f.cost" label="هزینه‌ی ریالی هر واحد (تومان)" dir="ltr" required :error="errors.cost" />
        <TextField v-if="f.mode === 'CUSTOM_FORMULA' && f.template === 'fx_markup_min_profit'" v-model:value="f.minProfit" label="حداقل سود (تومان)" dir="ltr" :error="errors.minProfit" />
        <TextField v-if="f.mode !== 'FIXED_IRR'" v-model:value="f.fixedFee" label="سود ثابت (تومان)" dir="ltr" :error="errors.fixedFee" />
      </div>
      <div class="pp__pair">
        <TextField v-model:value="f.min" label="کف قیمت (تومان)" dir="ltr" :error="errors.min" help="قیمت کمتر از این به همین مقدار می‌رسد." />
        <TextField v-model:value="f.max" label="سقف قیمت (تومان)" dir="ltr" :error="errors.max" help="قیمت بیشتر از این منتشر نمی‌شود." />
        <TextField v-model:value="f.floor" label="کف حاشیه‌ی سود (٪)" dir="ltr" suffix="٪" :error="errors.floor" help="کمتر از این فقط با تأیید نفر دوم." />
        <TextField v-model:value="f.step" label="گام گرد کردن (تومان)" dir="ltr" :error="errors.step" />
        <Select v-model:value="f.rounding" label="روش گرد کردن" :options="ROUNDING" />
        <TextField v-if="f.scope === 'package'" v-model:value="f.expires" label="پایان اعتبار این قیمت (اختیاری)" dir="ltr" help="بعد از این زمان، قاعده‌ی قبلی دوباره اعمال می‌شود." :input-props="{ type: 'datetime-local' }" />
      </div>
      <TextField v-model:value="f.reason" label="دلیل تغییر" required :error="errors.reason" />

      <div v-if="sim" class="pp__sim" aria-live="polite">
        <b>{{ sim.priceIrr ? `قیمت با این قاعده: ${irrToTomanText(sim.priceIrr)} تومان` : 'با این قاعده قیمتی منتشر نمی‌شود.' }}</b>
        <span>حاشیه‌ی سود: {{ bpText(sim.marginBp) }}<template v-if="sim.clamped">، به کف قیمت رسید</template></span>
        <Notice v-if="sim.error" tone="warn">{{ errorFa(sim.error) }}<template v-if="sim.candidateIrr"> (قیمت حساب‌شده: {{ irrToTomanText(sim.candidateIrr) }} تومان)</template></Notice>
        <KeyValueList :items="stepsOf(sim)" />
      </div>
      <div class="pp__acts">
        <Button variant="ghost" icon="refresh" :loading="busy" @click="simulate">شبیه‌سازی</Button>
        <Button variant="primary" icon="check" :loading="busy" @click="save()">ذخیره قاعده</Button>
      </div>
    </section>

    <section class="pp__card" aria-labelledby="pp-rules">
      <h2 id="pp-rules" class="pp__h2">نسخه‌های قاعده</h2>
      <p v-if="!p.rules.length" class="pp__hint">هنوز قاعده‌ای ثبت نشده است.</p>
      <div v-for="r in p.rules" :key="r.id" class="pp__rule">
        <div class="pp__row">
          <b>{{ r.scope === 'package' ? 'این بسته' : 'پیش‌فرض بازی' }}، نسخه‌ی {{ r.version.toLocaleString('fa-IR') }}: {{ PRICING_MODE_FA[r.mode] }}</b>
          <StatusChip :tone="r.id === p.effectiveRuleId ? 'ok' : STATUS_TONE[r.status]" size="sm">{{ r.id === p.effectiveRuleId ? 'در حال اجرا' : STATUS_FA[r.status] }}</StatusChip>
        </div>
        <span class="pp__hint">{{ r.reason }}، {{ faDateTime(r.createdAt) }}<template v-if="r.expiresAt">، تا {{ faDateTime(r.expiresAt) }}</template></span>
        <div v-if="r.status === 'pending_approval' && can('settings')" class="pp__acts">
          <Button variant="primary" size="sm" @click="deciding = { rule: r, decision: 'approved' }">تأیید سود زیر کف</Button>
          <Button variant="ghost" size="sm" @click="deciding = { rule: r, decision: 'rejected' }">رد</Button>
        </div>
      </div>
    </section>

    <section class="pp__card" aria-labelledby="pp-history">
      <h2 id="pp-history" class="pp__h2">تاریخچه‌ی قیمت</h2>
      <div class="pp__scroll" tabindex="0" role="region" aria-label="جدول تاریخچه‌ی قیمت">
        <table class="pp__table">
          <thead>
            <tr><th>زمان</th><th>علت</th><th>قیمت (تومان)</th><th>قبلی (تومان)</th><th>حاشیه‌ی سود</th><th>وضعیت</th></tr>
          </thead>
          <tbody>
            <tr v-for="h in p.history" :key="h.id">
              <td>{{ faDateTime(h.createdAt) }}</td>
              <td>{{ PUBLICATION_KIND_FA[h.kind] ?? h.kind }}</td>
              <td>{{ irrToTomanText(h.priceIrr) }}</td>
              <td>{{ irrToTomanText(h.previousIrr) }}</td>
              <td>{{ bpText(h.marginBp) }}</td>
              <td>{{ h.status === 'ok' ? 'منتشر شد' : errorFa(h.error) || 'متوقف' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <ConfirmDialog v-if="belowFloor" title="حاشیه‌ی سود زیر کف است" confirm-label="فرستادن برای تأیید" @confirm="belowFloor = false; save(true)" @cancel="belowFloor = false">
      این قاعده حاشیه‌ی سودی کمتر از کف مجاز می‌دهد. تا یک مدیر دیگر آن را تأیید نکند، قیمت فعلی عوض نمی‌شود.
    </ConfirmDialog>
    <ConfirmDialog v-if="deciding" :title="deciding.decision === 'approved' ? 'تأیید قاعده با سود زیر کف؟' : 'رد این قاعده؟'" :confirm-label="deciding.decision === 'approved' ? 'تأیید' : 'رد'" :danger="deciding.decision === 'approved'" @confirm="decide" @cancel="deciding = null">
      تصمیم شما با نام و زمان ثبت می‌شود.
    </ConfirmDialog>
  </main>
  <PageState v-else :state="state" @retry="retry" />
</template>

<style scoped>
.pp__head { display: flex; flex-direction: column; gap: var(--space-1); }
.pp__h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.pp__h2 { margin: 0; font-size: 15px; line-height: 24px; font-weight: 800; }
.pp__card { display: flex; flex-direction: column; gap: var(--space-3); max-width: 960px; padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.pp__row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; }
.pp__facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--space-2); margin: 0; }
.pp__facts dt { font-size: 12px; color: var(--fg-3); }
.pp__facts dd { margin: 0; font-size: 13px; line-height: 22px; font-weight: 700; }
.pp__pair { display: grid; gap: var(--space-3); }
.pp__field { display: flex; flex-direction: column; gap: 6px; }
.pp__label { font-size: 13px; line-height: 20px; font-weight: 700; }
.pp__hint { margin: 0; font-size: 12px; line-height: 20px; color: var(--fg-3); }
.pp__sim { display: flex; flex-direction: column; gap: 6px; padding: 12px; border-radius: 14px; background: var(--brand-soft); font-size: 13px; line-height: 22px; }
.pp__rule { display: flex; flex-direction: column; gap: 4px; padding: 12px; background: var(--surface-2); border-radius: 14px; font-size: 13px; }
.pp__acts { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.pp__scroll { overflow-x: auto; }
.pp__table { width: 100%; min-width: 640px; border-collapse: collapse; font-size: 13px; line-height: 20px; }
.pp__table th { text-align: start; padding: 8px; background: var(--surface-2); color: var(--fg-2); font-size: 12px; font-weight: 800; }
.pp__table td { padding: 8px; border-bottom: 1px solid var(--line); }
@media (min-width: 768px) {
  .pp__pair { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 1200px) {
  .pp__h1 { font-size: 24px; line-height: 36px; }
  .pp__card { padding: var(--space-4); border-radius: 20px; }
}
</style>
