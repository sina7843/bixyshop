<script setup lang="ts">
// BIXY-04: KYC rule builder and policy simulator (PRD §5.3, §18.3). Not designed: built from DS components.
// AND/OR rules with scope-free conditions, level, action, mandatory flag, priority, dates and message; saving
// publishes a new immutable policy version (`settings`). The simulator (`settings` or `verification`) runs a
// sample cart through the current or the edited rules on the server and explains every condition.
import { computed, ref, watchEffect } from 'vue'
import PageState from '@/components/PageState.vue'
import { Breadcrumb, Button, Checkbox, IconButton, Notice, SegmentedControl, Select, StatusChip, Switch, TextField } from '@/ds'
import { useScreen } from '@/fixtures'
import { errorMessage } from '@/lib/api'
import { can } from '@/lib/session'
import { toast } from '@/lib/toast'
import { irrToTomanText } from '@/lib/pricing'
import { adminPolicy, levelLabel, publishPolicy, simulatePolicy, tomanToIrr } from '@/lib/kyc'
import {
  CONDITION_FA,
  KYC_WINDOWS,
  RISK_FLAG_FA,
  RISK_FLAG_KINDS,
  WINDOW_FA,
  type ConditionResult,
  type KycCondition,
  type KycDecision,
  type KycPolicyDto,
  type KycRuleSpec,
  type RiskFlagKind,
} from '@bixyshop/shared'

const { data, state, retry } = useScreen<{ policy: KycPolicyDto }>('kyc-rules', { load: adminPolicy })
const policy = computed(() => data.value?.policy ?? null)
const canEdit = computed(() => can('settings'))

// ---- editable rules (amounts edited in toman, sent in IRR) ----
interface EditCond { type: KycCondition['type']; op: 'gte' | 'gt'; toman: string; extended: boolean; window: string; days: string; count: string; kinds: RiskFlagKind[]; raw?: KycCondition }
interface EditRule extends Omit<KycRuleSpec, 'conditions' | 'priority'> { priority: string; conditions: EditCond[] }
const rules = ref<EditRule[]>([])
const toToman = (irr: string) => (/^\d+$/.test(irr) && BigInt(irr) % 10n === 0n ? (BigInt(irr) / 10n).toString() : '')
function toEdit(c: KycCondition): EditCond {
  const e: EditCond = { type: c.type, op: 'gte', toman: '', extended: false, window: '24h', days: '30', count: '3', kinds: [] }
  if ('op' in c) e.op = c.op
  if ('amountIrr' in c) e.toman = toToman(c.amountIrr)
  if (c.type === 'line_unit_price') e.extended = c.extended
  if ('window' in c) e.window = c.window
  if (c.type === 'new_customer') e.days = String(c.days)
  if (c.type === 'rolling_orders') e.count = String(c.count)
  if (c.type === 'risk_flag') e.kinds = [...c.kinds]
  if (c.type === 'group') e.raw = c // nested groups stay as they are (edit through the API)
  return e
}
watchEffect(() => {
  const p = policy.value
  if (!p) return
  rules.value = p.rules.filter((r) => r.origin === 'custom').map(({ id: _i, origin: _o, ...r }) => ({ ...r, priority: String(r.priority), conditions: r.conditions.map(toEdit) }))
})
const limitsRules = computed(() => policy.value?.rules.filter((r) => r.origin === 'limits') ?? [])

const TYPES = (['cart_total', 'line_unit_price', 'sku_always_check', 'sku_high_risk', 'new_customer', 'rolling_spend', 'rolling_orders', 'account_total', 'risk_flag', 'always'] as const).map((t) => ({ value: t, label: CONDITION_FA[t] }))
const OPS = [{ value: 'gte', label: 'برابر یا بیشتر' }, { value: 'gt', label: 'بیشتر' }]
const WINDOWS = KYC_WINDOWS.map((w) => ({ value: w, label: WINDOW_FA[w] }))
const LEVELS = computed(() => (policy.value?.levels ?? []).filter((l) => l.level >= 2).map((l) => ({ value: String(l.level), label: l.name })))
const hasAmount = (t: string) => t === 'cart_total' || t === 'line_unit_price' || t === 'rolling_spend' || t === 'account_total'

function fromEdit(c: EditCond): KycCondition | null {
  if (c.raw) return c.raw
  const amountIrr = tomanToIrr(c.toman)
  if (hasAmount(c.type) && !amountIrr) return null
  switch (c.type) {
    case 'cart_total':
    case 'account_total':
      return { type: c.type, op: c.op, amountIrr: amountIrr! }
    case 'line_unit_price':
      return { type: c.type, op: c.op, amountIrr: amountIrr!, extended: c.extended }
    case 'rolling_spend':
      return { type: c.type, window: c.window as '24h', op: c.op, amountIrr: amountIrr! }
    case 'rolling_orders':
      return { type: c.type, window: c.window as '24h', count: Number(c.count) || 2 }
    case 'new_customer':
      return { type: c.type, days: Number(c.days) || 1 }
    case 'risk_flag':
      return { type: c.type, kinds: c.kinds }
    default:
      return { type: c.type } as KycCondition
  }
}
const newCond = (): EditCond => ({ type: 'cart_total', op: 'gte', toman: '', extended: false, window: '24h', days: '30', count: '3', kinds: [] })
function addRule() {
  rules.value.push({ key: `rule-${rules.value.length + 1}`, name: 'قانون تازه', enabled: true, priority: '100', scope: { gameIds: [], packageIds: [] }, effectiveFrom: null, effectiveTo: null, operator: 'AND', conditions: [newCond()], requiredLevel: 2, action: 'REQUIRE_LEVEL', mandatory: false, message: 'برای این خرید احراز لازم است.' })
}
const error = ref('')
function specs(): KycRuleSpec[] | null {
  const out: KycRuleSpec[] = []
  for (const r of rules.value) {
    const conditions = r.conditions.map(fromEdit)
    if (!conditions.length || conditions.some((c) => !c)) {
      error.value = `در «${r.name}» مبلغ هر شرط را به تومان و با رقم وارد کنید.`
      return null
    }
    out.push({ ...r, priority: Number(r.priority) || 0, conditions: conditions as KycCondition[] })
  }
  error.value = ''
  return out
}

const saving = ref(false)
async function save() {
  const p = policy.value
  const list = specs()
  if (!p || !list) return
  saving.value = true
  try {
    await publishPolicy({ baseVersion: p.version, note: 'قانون‌های احراز', levels: p.levels, limits: p.limits, outage: p.outage, rules: list })
    toast('نسخه‌ی تازه‌ی سیاست منتشر شد.')
    await retry()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    saving.value = false
  }
}

// ---- simulator ----
const sim = ref({ lines: [{ toman: '', qty: '1', alwaysCheck: false, highRisk: false }], level: '1', ageDays: '365', prevToman: '0', spend24: '0', spend7: '0', spend30: '0', orders24: '0', flags: [] as RiskFlagKind[], edited: true })
const result = ref<KycDecision | null>(null)
const simBusy = ref(false)
async function simulate() {
  const lines = sim.value.lines.map((l) => ({ unitPriceIrr: tomanToIrr(l.toman), quantity: Number(l.qty) || 1, alwaysCheck: l.alwaysCheck, highRisk: l.highRisk }))
  const irr = (v: string) => tomanToIrr(v) ?? '0'
  if (lines.some((l) => !l.unitPriceIrr)) return (error.value = 'قیمت هر قلم را به تومان وارد کنید.')
  const list = sim.value.edited ? specs() : undefined
  if (list === null) return
  simBusy.value = true
  try {
    const r = await simulatePolicy({
      ...(list ? { rules: list } : {}),
      lines,
      customer: {
        level: Number(sim.value.level),
        accountAgeDays: Number(sim.value.ageDays) || 0,
        openFlags: sim.value.flags,
        previousAccountIrr: irr(sim.value.prevToman),
        spendIrr: { '24h': irr(sim.value.spend24), '7d': irr(sim.value.spend7), '30d': irr(sim.value.spend30) },
        orders: { '24h': Number(sim.value.orders24) || 0, '7d': Number(sim.value.orders24) || 0, '30d': Number(sim.value.orders24) || 0 },
      },
    })
    result.value = r.decision
    error.value = ''
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    simBusy.value = false
  }
}
const OUTCOME_FA = { READY_FOR_PAYMENT: 'آماده‌ی پرداخت', KYC_REQUIRED: 'احراز لازم است', REVIEW_REQUIRED: 'بررسی همکار لازم است' } as const
const money = (irr?: string) => (irr ? `${irrToTomanText(irr)} تومان` : '')
function explain(c: ConditionResult): string {
  const mark = c.matched ? 'برقرار' : 'برقرار نیست'
  const w = c.window ? ` (${WINDOW_FA[c.window]})` : ''
  switch (c.type) {
    case 'cart_total':
    case 'line_unit_price':
    case 'rolling_spend':
    case 'account_total':
      return `${CONDITION_FA[c.type]}${w}: ${money(c.actual)}، آستانه ${money(c.threshold)}، ${mark}`
    case 'new_customer':
      return `عمر حساب: ${Number(c.actual).toLocaleString('fa-IR')} روز، کمتر از ${Number(c.threshold).toLocaleString('fa-IR')} روز، ${mark}`
    case 'rolling_orders':
      return `${CONDITION_FA[c.type]}${w}: ${Number(c.actual).toLocaleString('fa-IR')}، آستانه ${Number(c.threshold).toLocaleString('fa-IR')}، ${mark}`
    case 'group':
      return `${CONDITION_FA.group}: ${(c.children ?? []).map(explain).join('؛ ')}، ${mark}`
    default:
      return `${CONDITION_FA[c.type]}: ${mark}`
  }
}
const lv = (n: number) => (policy.value ? levelLabel(policy.value.levels, n) : String(n))
const crumbs = [{ label: 'سقف‌ها و سطح احراز', to: '/admin/settings/limits' }, { label: 'قانون‌های احراز' }]
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: BIXY-04 KYC rule builder and simulator -->
  <main v-if="policy" class="adm-page kr">
    <div class="kr__head">
      <Breadcrumb :items="crumbs" />
      <h1 class="kr__h1">قانون‌های احراز و آزمایش سیاست</h1>
      <p class="kr__lead">همه‌ی قانون‌های فعال بررسی می‌شوند و بالاترین سطح لازم برنده است. قانون «اجباری» با هیچ استثنایی کنار نمی‌رود. مبلغ‌ها تصمیم مدیریت‌اند، نه سقف قانونی. نسخه‌ی فعلی: {{ policy.version.toLocaleString('fa-IR') }}</p>
    </div>
    <Notice v-if="error" tone="err" title="بررسی کنید">{{ error }}</Notice>

    <section class="kr__card" aria-labelledby="kr-limits">
      <h2 id="kr-limits" class="kr__h2">قانون‌های سقف‌ها</h2>
      <p class="kr__small">از صفحه‌ی «سقف‌ها و سطح احراز» ساخته می‌شوند.</p>
      <ul class="kr__list">
        <li v-for="r in limitsRules" :key="r.key"><b>{{ r.name }}</b>، {{ r.action === 'REVIEW' ? 'بررسی همکار' : lv(r.requiredLevel) }}</li>
        <li v-if="!limitsRules.length">هیچ سقفی فعال نیست.</li>
      </ul>
    </section>

    <section v-for="(r, ri) in rules" :key="ri" class="kr__card" :aria-label="r.name">
      <div class="kr__row">
        <TextField v-model:value="r.name" label="نام قانون" :read-only="!canEdit" />
        <TextField v-model:value="r.key" label="شناسه" dir="ltr" :read-only="!canEdit" help="حروف کوچک لاتین، رقم، نقطه یا خط تیره" />
        <Switch v-model:checked="r.enabled" label="فعال" :disabled="!canEdit" />
      </div>
      <div class="kr__row">
        <SegmentedControl v-model:value="r.operator" :options="[{ value: 'AND', label: 'همه‌ی شرط‌ها (و)' }, { value: 'OR', label: 'یکی از شرط‌ها (یا)' }]" label="ترکیب شرط‌ها" />
        <Select :value="String(r.requiredLevel)" label="سطح لازم" :options="LEVELS" :disabled="!canEdit" @update:value="(v: string) => (r.requiredLevel = Number(v) as 2)" />
        <Select v-model:value="r.action" label="اقدام" :options="[{ value: 'REQUIRE_LEVEL', label: 'احراز سطح لازم' }, { value: 'REVIEW', label: 'نگه داشتن برای بررسی همکار' }]" :disabled="!canEdit" />
        <TextField v-model:value="r.priority" label="اولویت" dir="ltr" :read-only="!canEdit" help="کمتر یعنی جلوتر" :input-props="{ inputmode: 'numeric' }" />
        <Switch v-model:checked="r.mandatory" label="اجباری (بدون استثنا)" :disabled="!canEdit" />
      </div>
      <div v-for="(c, ci) in r.conditions" :key="ci" class="kr__cond">
        <template v-if="c.raw"><span class="kr__small">گروه شرط تودرتو (از راه API ویرایش می‌شود)</span></template>
        <template v-else>
          <Select v-model:value="c.type" label="شرط" :options="TYPES" :disabled="!canEdit" />
          <Select v-if="hasAmount(c.type)" v-model:value="c.op" label="مقایسه" :options="OPS" :disabled="!canEdit" />
          <TextField v-if="hasAmount(c.type)" v-model:value="c.toman" label="مبلغ (تومان)" suffix="تومان" dir="ltr" :read-only="!canEdit" :input-props="{ inputmode: 'numeric' }" />
          <Checkbox v-if="c.type === 'line_unit_price'" v-model:checked="c.extended" label="جمع ردیف (تعداد × قیمت) هم" :disabled="!canEdit" />
          <Select v-if="c.type === 'rolling_spend' || c.type === 'rolling_orders'" v-model:value="c.window" label="بازه" :options="WINDOWS" :disabled="!canEdit" />
          <TextField v-if="c.type === 'rolling_orders'" v-model:value="c.count" label="تعداد سفارش" dir="ltr" :read-only="!canEdit" />
          <TextField v-if="c.type === 'new_customer'" v-model:value="c.days" label="عمر حساب کمتر از (روز)" dir="ltr" :read-only="!canEdit" />
          <div v-if="c.type === 'risk_flag'" class="kr__flags">
            <Checkbox v-for="k in RISK_FLAG_KINDS" :key="k" :checked="c.kinds.includes(k)" :label="RISK_FLAG_FA[k]" :disabled="!canEdit" @update:checked="(on: boolean) => (c.kinds = on ? [...c.kinds, k] : c.kinds.filter((x) => x !== k))" />
          </div>
        </template>
        <IconButton v-if="canEdit && r.conditions.length > 1" icon="x" label="حذف شرط" variant="ghost" size="sm" @click="r.conditions.splice(ci, 1)" />
      </div>
      <TextField v-model:value="r.message" label="پیام به مشتری" multiline :rows="2" :read-only="!canEdit" />
      <div v-if="canEdit" class="kr__actions">
        <Button variant="ghost" size="sm" icon="plus" @click="r.conditions.push(newCond())">افزودن شرط</Button>
        <Button variant="ghost" size="sm" icon="x-circle" @click="rules.splice(ri, 1)">حذف قانون</Button>
      </div>
    </section>
    <div v-if="canEdit" class="kr__actions">
      <Button variant="secondary" icon="plus" @click="addRule">افزودن قانون</Button>
      <Button variant="primary" icon="check" :loading="saving" @click="save">انتشار نسخه‌ی تازه</Button>
    </div>
    <Notice v-else tone="info">ویرایش قانون‌ها فقط با دسترسی «تنظیمات» است؛ آزمایش برای شما باز است.</Notice>

    <section class="kr__card" aria-labelledby="kr-sim">
      <h2 id="kr-sim" class="kr__h2">آزمایش سیاست</h2>
      <p class="kr__small">یک سبد و مشتری نمونه؛ چیزی ذخیره نمی‌شود.</p>
      <div v-for="(l, li) in sim.lines" :key="li" class="kr__row">
        <TextField v-model:value="l.toman" label="قیمت یک قلم (تومان)" suffix="تومان" dir="ltr" :input-props="{ inputmode: 'numeric' }" />
        <TextField v-model:value="l.qty" label="تعداد" dir="ltr" :input-props="{ inputmode: 'numeric' }" />
        <Checkbox v-model:checked="l.alwaysCheck" label="احراز همیشگی" />
        <Checkbox v-model:checked="l.highRisk" label="پرریسک" />
      </div>
      <Button variant="ghost" size="sm" icon="plus" @click="sim.lines.push({ toman: '', qty: '1', alwaysCheck: false, highRisk: false })">افزودن قلم</Button>
      <div class="kr__row">
        <Select v-model:value="sim.level" label="سطح فعلی مشتری" :options="(policy.levels).map((x) => ({ value: String(x.level), label: x.name }))" />
        <TextField v-model:value="sim.ageDays" label="عمر حساب (روز)" dir="ltr" />
        <TextField v-model:value="sim.prevToman" label="خریدهای قبلی از ابتدای عضویت (تومان)" suffix="تومان" dir="ltr" />
      </div>
      <div class="kr__row">
        <TextField v-model:value="sim.spend24" label="خرید ۲۴ ساعت اخیر (تومان)" suffix="تومان" dir="ltr" />
        <TextField v-model:value="sim.spend7" label="خرید ۷ روز اخیر (تومان)" suffix="تومان" dir="ltr" />
        <TextField v-model:value="sim.spend30" label="خرید ۳۰ روز اخیر (تومان)" suffix="تومان" dir="ltr" />
        <TextField v-model:value="sim.orders24" label="سفارش‌های قبلی در بازه" dir="ltr" />
      </div>
      <div class="kr__flags">
        <Checkbox v-for="k in RISK_FLAG_KINDS" :key="k" :checked="sim.flags.includes(k)" :label="RISK_FLAG_FA[k]" @update:checked="(on: boolean) => (sim.flags = on ? [...sim.flags, k] : sim.flags.filter((x) => x !== k))" />
      </div>
      <Checkbox v-model:checked="sim.edited" label="با قانون‌های ویرایش‌شده‌ی همین صفحه (نه نسخه‌ی منتشرشده)" />
      <Button variant="primary" icon="check" :loading="simBusy" @click="simulate">آزمایش</Button>

      <div v-if="result" class="kr__result" role="status">
        <div class="kr__row">
          <StatusChip :tone="result.paymentAllowed ? 'ok' : 'warn'">{{ OUTCOME_FA[result.outcome] }}</StatusChip>
          <span>سطح لازم: <b>{{ lv(result.requiredLevel) }}</b>، جمع سبد: <b>{{ money(result.amounts.cartTotalIrr) }}</b></span>
        </div>
        <p v-if="result.messageFa">پیام به مشتری: «{{ result.messageFa }}»</p>
        <h3 class="kr__h3">قانون‌های برقرار</h3>
        <ul class="kr__list">
          <li v-for="m in result.matched" :key="m.key">
            <b>{{ m.name }}</b> ({{ m.source === 'sku' ? 'الزام بسته' : m.key }})، {{ m.action === 'REVIEW' ? 'بررسی همکار' : lv(m.requiredLevel) }}<template v-if="m.mandatory">، اجباری</template><template v-if="m.waivedBy">، با استثنا کنار رفت</template>
            <ul><li v-for="(c, ci) in m.conditions" :key="ci">{{ explain(c) }}</li></ul>
          </li>
          <li v-if="!result.matched.length">هیچ قانونی برقرار نیست.</li>
        </ul>
        <h3 class="kr__h3">قانون‌های برقرارنشده</h3>
        <ul class="kr__list">
          <li v-for="m in result.notMatched" :key="m.key">
            <b>{{ m.name }}</b>
            <ul><li v-for="(c, ci) in m.conditions" :key="ci">{{ explain(c) }}</li></ul>
          </li>
        </ul>
      </div>
    </section>
  </main>
  <PageState v-else :state="state" @retry="retry" />
</template>

<style scoped>
.kr { display: flex; flex-direction: column; gap: 16px; }
.kr__head { display: flex; flex-direction: column; gap: 4px; }
.kr__h1 { margin: 0; font-size: 22px; line-height: 34px; font-weight: 900; }
.kr__h2 { margin: 0; font-size: 16px; line-height: 26px; font-weight: 800; }
.kr__h3 { margin: 8px 0 0; font-size: 14px; font-weight: 800; }
.kr__lead, .kr__small { margin: 0; font-size: 12.5px; line-height: 22px; color: var(--fg-3); }
.kr__card { display: flex; flex-direction: column; gap: 12px; padding: 16px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.kr__row { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-end; }
.kr__row > * { flex: 1 1 180px; min-width: 0; }
.kr__cond { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; padding: 10px; border-radius: 14px; background: var(--surface-2); }
.kr__cond > * { flex: 1 1 160px; min-width: 0; }
.kr__flags { display: flex; flex-wrap: wrap; gap: 8px 16px; }
.kr__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.kr__list { margin: 0; padding-inline-start: 20px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; line-height: 22px; }
.kr__result { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 14px; background: var(--surface-2); font-size: 13px; }
</style>
