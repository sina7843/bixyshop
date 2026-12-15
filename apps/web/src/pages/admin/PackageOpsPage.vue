<script setup lang="ts">
// BIXY-02: one package's sale gate, compliance reviews (PRD §18.4), supplier batches (actual cost) and code vault
// status. Not designed: built from DS components. Codes are never shown; the server never returns them.
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { Breadcrumb, Button, Checkbox, ConfirmDialog, Notice, SegmentedControl, Select, StatusChip, Switch, TextField, faDigits, formatToman } from '@/ds'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { FULFILLMENT_LABELS_FA, GATE_REASON_FA, PLATFORM_LABELS_FA, REGION_LABELS_FA, parseDecimal, toLatinDigits } from '@bixyshop/shared'
import { ApiError, api, errorMessage } from '@/lib/api'
import { REVIEW_STATUS_FA, UNIT_STATUS_FA, faDate, irrToTomanString, tomanToIrr, type AdminGame, type AdminPackage, type Batch, type Review, type Supplier, type Unit } from '@/lib/admin-catalog'
import { etaFa } from '@/lib/catalog'
import { can } from '@/lib/session'
import { toast } from '@/lib/toast'

interface Data { game: AdminGame; package: AdminPackage; reviews: Review[]; batches: Batch[]; units: Unit[]; unitsTotal: number; unitCounts: Partial<Record<Unit['status'], number>>; suppliers: Supplier[] }
const route = useRoute()
const id = computed(() => String(route.params.packageId))
async function load(): Promise<Data> {
  const [d, s] = await Promise.all([
    api<Omit<Data, 'suppliers'>>(`/api/admin/packages/${encodeURIComponent(id.value)}`),
    api<{ suppliers: Supplier[] }>('/api/admin/suppliers'),
  ])
  return { ...d, suppliers: s.suppliers }
}
const { data, state, retry } = useScreen<Data>('admin-package', { load })

const pkg = computed(() => data.value?.package)
const isCode = computed(() => pkg.value?.fulfillmentType === 'code')
const supplierName = (sid: string) => data.value?.suppliers.find((s) => s.id === sid)?.name ?? '—'
const activeSuppliers = computed(() => (data.value?.suppliers ?? []).filter((s) => s.status === 'active').map((s) => ({ value: s.id, label: s.name })))
const crumbs = computed(() => [{ label: 'بازی‌ها و بسته‌ها', to: { name: 'admin-products', query: { game: data.value?.game.id } } }, data.value?.game.nameEn ?? '', `${pkg.value?.label ?? ''} ${pkg.value?.unitName ?? ''}`])
const reviewTone = { pending: 'warn', approved: 'ok', rejected: 'err', revoked: 'neutral' } as const

const busy = ref(false)
async function run(task: () => Promise<unknown>, done: string): Promise<boolean> {
  busy.value = true
  try {
    await task()
    toast(done)
    await retry()
    return true
  } catch (e) {
    const reasons = e instanceof ApiError ? (e.details as { reasons?: (keyof typeof GATE_REASON_FA)[] } | undefined)?.reasons : undefined
    toast(reasons?.length ? `${errorMessage(e)} ${reasons.map((r) => GATE_REASON_FA[r]).join(' ')}` : errorMessage(e), 'err')
    return false
  } finally {
    busy.value = false
  }
}

// The switch shows the server's answer: a refused listing re-renders it off (the native input already flipped).
const switchKey = ref(0)
async function setListed(listed: boolean) {
  await run(() => api(`/api/admin/packages/${id.value}`, { method: 'PATCH', body: { listed } }), listed ? 'بسته برای فروش ثبت شد.' : 'بسته از فروش برداشته شد.')
  switchKey.value++
}

// ---- review form
const open = ref<'review' | 'batch' | 'adjust' | null>(null)
const nextYear = () => new Date(Date.now() + 180 * 86_400_000).toISOString().slice(0, 10)
const rv = ref({ supplierId: '', terms: '', evidence: '', path: '', psp: false, pspRef: '', restrictions: '', due: nextYear() })
function reviewForm() {
  rv.value = { supplierId: activeSuppliers.value[0]?.value ?? '', terms: '', evidence: '', path: '', psp: false, pspRef: '', restrictions: '', due: nextYear() }
  open.value = 'review'
}
async function submitReview() {
  const p = pkg.value!
  const r = rv.value
  const ok = await run(
    () =>
      api(`/api/admin/packages/${p.id}/reviews`, {
        method: 'POST',
        body: {
          supplierId: r.supplierId,
          publisherTermsRef: r.terms,
          evidenceRef: r.evidence,
          supplyPath: r.path,
          fulfillmentType: p.fulfillmentType,
          regions: [p.region],
          platforms: [p.platform],
          pspCategoryAccepted: r.psp,
          pspRef: r.pspRef,
          restrictions: r.restrictions,
          // End of that day, Tehran time.
          reviewDueAt: new Date(`${toLatinDigits(r.due)}T23:59:00+03:30`).toISOString(),
        },
      }),
    'بررسی ثبت شد؛ نفر دوم با دسترسی «تنظیمات» آن را تأیید می‌کند.',
  )
  if (ok) open.value = null
}
const deciding = ref<{ review: Review; decision: 'approved' | 'rejected' | 'revoked' } | null>(null)
const DECISION_FA = { approved: 'تأیید', rejected: 'رد', revoked: 'لغو تأیید' } as const
async function decide() {
  const d = deciding.value!
  deciding.value = null
  await run(() => api(`/api/admin/reviews/${d.review.id}/decision`, { method: 'POST', body: { decision: d.decision } }), `بررسی ${DECISION_FA[d.decision]} شد.`)
}

// ---- batch form (procurement currency USD or IRR; IRR entered in toman, sent as rial)
const CURRENCIES = ['دلار آمریکا (USD)', 'تومان']
const bt = ref({ supplierId: '', currency: CURRENCIES[0]!, paid: '', fees: '0', units: '', invoice: '', date: new Date().toISOString().slice(0, 10), codes: '' })
const btErrors = ref<Record<string, string | undefined>>({})
function batchForm() {
  bt.value = { supplierId: activeSuppliers.value[0]?.value ?? '', currency: CURRENCIES[0]!, paid: '', fees: '0', units: '', invoice: '', date: new Date().toISOString().slice(0, 10), codes: '' }
  btErrors.value = {}
  open.value = 'batch'
}
const usd = computed(() => bt.value.currency === CURRENCIES[0])
const codeList = computed(() => bt.value.codes.split(/\r?\n/).map((c) => c.trim()).filter(Boolean))
async function submitBatch() {
  const b = bt.value
  const units = Number(toLatinDigits(b.units.trim()))
  const money = (v: string) => (usd.value ? (parseDecimal(v, 2) === null ? null : toLatinDigits(v.trim())) : tomanToIrr(v))
  const paid = money(b.paid)
  const fees = money(b.fees || '0')
  btErrors.value = {
    paid: paid ? undefined : usd.value ? 'مبلغ را به دلار و حداکثر با دو رقم اعشار بنویسید.' : 'مبلغ را به تومان و بدون اعشار بنویسید.',
    fees: fees ? undefined : usd.value ? 'کارمزد را به دلار بنویسید.' : 'کارمزد را به تومان بنویسید.',
    units: Number.isInteger(units) && units > 0 ? undefined : 'تعداد واحد دریافتی را بنویسید.',
    invoice: b.invoice.trim() ? undefined : 'شماره فاکتور یا مرجع خرید را بنویسید.',
    codes: !isCode.value || codeList.value.length === units ? undefined : `تعداد کدها (${codeList.value.length.toLocaleString('fa-IR')}) با تعداد واحد برابر نیست.`,
  }
  if (Object.values(btErrors.value).some(Boolean)) return
  const p = pkg.value!
  const ok = await run(
    () =>
      api('/api/admin/inventory/batches', {
        method: 'POST',
        body: {
          packageId: p.id,
          supplierId: b.supplierId,
          currency: usd.value ? 'USD' : 'IRR',
          amountPaid: paid,
          fees,
          unitsReceived: units,
          invoiceRef: b.invoice,
          region: p.region,
          purchasedAt: new Date(`${toLatinDigits(b.date)}T12:00:00+03:30`).toISOString(),
          ...(isCode.value ? { codes: codeList.value } : {}),
        },
      }),
    'خرید ثبت شد.',
  )
  if (ok) {
    b.codes = ''
    open.value = null
  }
}
const money = (b: Batch, v: string) => (b.currency === 'USD' ? `$${v}` : `${formatToman(irrToTomanString(v) || '0')} تومان`)
// Decimal strings from the server, shown without float conversion: «۲٬۶۶۶٬۶۶۶٫۶۶۶۷ ریال».
const decimalFa = (v: string) => {
  const [whole = '0', frac = ''] = v.split('.')
  return `${formatToman(whole)}${frac ? `٫${faDigits(frac)}` : ''}`
}
const unitCost = (b: Batch) => (b.currency === 'USD' ? `$${b.unitCost}` : `${decimalFa(b.unitCost)} ریال`)

// ---- adjust / void
const adj = ref({ batch: null as Batch | null, delta: '', reason: '' })
function adjustForm(b: Batch) {
  adj.value = { batch: b, delta: '', reason: '' }
  open.value = 'adjust'
}
async function submitAdjust() {
  const delta = Number(toLatinDigits(adj.value.delta.trim()).replace('−', '-'))
  if (!Number.isInteger(delta) || !delta || !adj.value.reason.trim()) return toast('تغییر (مثبت یا منفی) و دلیل را بنویسید.', 'err')
  const ok = await run(() => api(`/api/admin/inventory/batches/${adj.value.batch!.id}/adjust`, { method: 'POST', body: { delta, reason: adj.value.reason } }), 'موجودی اصلاح شد.')
  if (ok) open.value = null
}
const voiding = ref<Unit | null>(null)
async function voidUnit() {
  const u = voiding.value!
  voiding.value = null
  await run(() => api(`/api/admin/inventory/units/${u.id}/void`, { method: 'POST', body: { reason: 'باطل‌شده توسط مدیر کاتالوگ' } }), 'کد باطل شد.')
}
const availableUnits = computed(() => data.value?.unitCounts.available ?? 0)
// Vault rows come in pages of 500; the next page is appended.
async function moreUnits() {
  const d = data.value!
  busy.value = true
  try {
    const r = await api<{ units: Unit[]; total: number }>(`/api/admin/inventory/units?packageId=${encodeURIComponent(id.value)}&offset=${d.units.length}`)
    data.value = { ...d, units: [...d.units, ...r.units], unitsTotal: r.total }
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: BIXY-02 package compliance and stock -->
  <main v-if="data && pkg" class="adm-page po">
    <div class="po__head">
      <Breadcrumb :items="crumbs" />
      <h1 class="po__h1"><bdi>{{ pkg.label }}</bdi> {{ pkg.unitName }}، <bdi dir="auto">{{ data.game.nameEn }}</bdi></h1>
    </div>

    <section class="po__card" aria-labelledby="po-sale">
      <div class="po__row">
        <h2 id="po-sale" class="po__h2">وضعیت فروش</h2>
        <StatusChip :tone="pkg.purchasable ? 'ok' : 'warn'" size="sm">{{ pkg.purchasable ? 'قابل خرید' : 'قابل خرید نیست' }}</StatusChip>
      </div>
      <ul v-if="pkg.reasons.length" class="po__list">
        <li v-for="r in pkg.reasons" :key="r">{{ GATE_REASON_FA[r] }}</li>
      </ul>
      <dl class="po__facts">
        <div><dt>قیمت فروش</dt><dd>{{ pkg.priceIrr ? `${formatToman(irrToTomanString(pkg.priceIrr))} تومان` : '—' }}</dd></div>
        <div><dt>موجودی</dt><dd>{{ pkg.stock.toLocaleString('fa-IR') }} <StatusChip v-if="pkg.lowStock" tone="warn" size="sm">کم</StatusChip></dd></div>
        <div><dt>روش تحویل</dt><dd>{{ FULFILLMENT_LABELS_FA[pkg.fulfillmentType] }}، {{ etaFa(pkg.etaMinutes) }}</dd></div>
        <div><dt>منطقه و پلتفرم</dt><dd>{{ REGION_LABELS_FA[pkg.region] }}، {{ PLATFORM_LABELS_FA[pkg.platform] }}{{ pkg.regionLocked ? '، قفل منطقه' : '' }}</dd></div>
      </dl>
      <Button v-if="can('rates')" variant="ghost" size="sm" icon-end="chevron-left" :to="{ name: 'admin-package-pricing', params: { packageId: pkg.id } }">قاعده‌ی قیمت و تاریخچه</Button>
      <Switch :key="switchKey" :checked="pkg.listed" :disabled="busy" label="ثبت برای فروش" description="فقط با بررسی تأییدشده‌ی معتبر روشن می‌شود." @change="setListed" />
      <Notice tone="info">بیکسی‌شاپ فروشنده‌ی رسمی ناشر نیست؛ هیچ بسته‌ای را بدون مدرک، «مجاز از طرف ناشر» معرفی نکنید.</Notice>
    </section>

    <section class="po__card" aria-labelledby="po-reviews">
      <div class="po__row">
        <h2 id="po-reviews" class="po__h2">بررسی انطباق (ناشر، تأمین‌کننده، درگاه)</h2>
        <Button variant="ghost" size="sm" icon="plus" :disabled="!activeSuppliers.length" disabled-reason="اول یک تأمین‌کننده‌ی فعال ثبت کنید." @click="reviewForm">ثبت بررسی</Button>
      </div>
      <p v-if="!data.reviews.length" class="po__hint">هنوز بررسی‌ای ثبت نشده است.</p>
      <article v-for="r in data.reviews" :key="r.id" class="po__review">
        <div class="po__row">
          <b>{{ supplierName(r.supplierId) }}</b>
          <StatusChip :tone="reviewTone[r.status]" size="sm">{{ REVIEW_STATUS_FA[r.status] }}</StatusChip>
        </div>
        <dl class="po__facts">
          <div><dt>مدرک</dt><dd dir="auto">{{ r.evidenceRef }}</dd></div>
          <div><dt>شرایط ناشر</dt><dd dir="auto">{{ r.publisherTermsRef }}</dd></div>
          <div><dt>مسیر تأمین</dt><dd dir="auto">{{ r.supplyPath }}</dd></div>
          <div><dt>پذیرش درگاه</dt><dd>{{ r.pspCategoryAccepted ? 'پذیرفته' : 'ثبت نشده' }}<template v-if="r.pspRef"> (<bdi dir="auto">{{ r.pspRef }}</bdi>)</template></dd></div>
          <div><dt>بررسی بعدی</dt><dd>{{ faDate(r.reviewDueAt) }}</dd></div>
          <div><dt>ثبت / تصمیم</dt><dd>{{ faDate(r.submittedAt) }} / {{ faDate(r.decidedAt) }}</dd></div>
        </dl>
        <div v-if="can('settings') && (r.status === 'pending' || r.status === 'approved')" class="po__acts">
          <template v-if="r.status === 'pending'">
            <Button variant="primary" size="sm" :disabled="busy" @click="deciding = { review: r, decision: 'approved' }">تأیید</Button>
            <Button variant="ghost" size="sm" :disabled="busy" @click="deciding = { review: r, decision: 'rejected' }">رد</Button>
          </template>
          <Button v-else variant="danger" size="sm" :disabled="busy" @click="deciding = { review: r, decision: 'revoked' }">لغو تأیید</Button>
        </div>
      </article>
    </section>

    <section class="po__card" aria-labelledby="po-batches">
      <div class="po__row">
        <h2 id="po-batches" class="po__h2">خرید از تأمین‌کننده و موجودی</h2>
        <Button variant="ghost" size="sm" icon="plus" :disabled="!activeSuppliers.length" disabled-reason="اول یک تأمین‌کننده‌ی فعال ثبت کنید." @click="batchForm">ثبت خرید</Button>
      </div>
      <p class="po__hint">بهای هر واحد از مبلغ واقعی پرداخت‌شده و کارمزد حساب می‌شود، نه ارزش اسمی. فقط خرید از تأمین‌کننده‌ی بررسی تأییدشده جزو موجودی قابل فروش است. <RouterLink :to="{ name: 'admin-suppliers' }">تأمین‌کننده‌ها</RouterLink></p>
      <div v-if="data.batches.length" class="po__scroll" tabindex="0" role="region" aria-label="جدول خریدها، با اسکرول افقی">
        <table class="po__table">
          <thead>
            <tr><th>تاریخ</th><th>تأمین‌کننده</th><th>مبلغ</th><th>کارمزد</th><th>دریافتی</th><th>موجود</th><th>رزرو</th><th>بهای هر واحد</th><th>مرجع</th><th></th></tr>
          </thead>
          <tbody>
            <tr v-for="b in data.batches" :key="b.id">
              <td>{{ faDate(b.purchasedAt) }}</td>
              <td>{{ b.supplierName }} <StatusChip v-if="b.supplierId !== pkg.approvedSupplierId" tone="neutral" size="sm">خارج از تأیید</StatusChip></td>
              <td><bdi>{{ money(b, b.amountPaid) }}</bdi></td>
              <td><bdi>{{ money(b, b.fees) }}</bdi></td>
              <td>{{ b.unitsReceived.toLocaleString('fa-IR') }}</td>
              <td>{{ b.unitsAvailable.toLocaleString('fa-IR') }}</td>
              <td>{{ b.unitsReserved.toLocaleString('fa-IR') }}</td>
              <td><bdi>{{ unitCost(b) }}</bdi></td>
              <td dir="auto">{{ b.invoiceRef }}</td>
              <td><Button v-if="!isCode" variant="ghost" size="sm" @click="adjustForm(b)">اصلاح</Button></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="isCode" class="po__card" aria-labelledby="po-codes">
      <div class="po__row">
        <h2 id="po-codes" class="po__h2">کدها</h2>
        <span class="po__hint">{{ availableUnits.toLocaleString('fa-IR') }} کد موجود</span>
      </div>
      <p class="po__hint">کدها رمزنگاری‌شده نگه داری می‌شوند و در هیچ فهرستی نمایش داده نمی‌شوند.</p>
      <ul class="po__units">
        <li v-for="u in data.units" :key="u.id" class="po__row">
          <span><bdi dir="ltr" class="bx-id">{{ u.id.slice(0, 8) }}</bdi> · {{ faDate(u.createdAt) }}</span>
          <span class="po__acts">
            <StatusChip :tone="u.status === 'available' ? 'ok' : 'neutral'" size="sm">{{ UNIT_STATUS_FA[u.status] }}</StatusChip>
            <Button v-if="u.status === 'available'" variant="ghost" size="sm" :disabled="busy" @click="voiding = u">باطل کردن</Button>
          </span>
        </li>
      </ul>
      <div v-if="data.units.length < data.unitsTotal" class="po__row">
        <span class="po__hint">نمایش {{ data.units.length.toLocaleString('fa-IR') }} از {{ data.unitsTotal.toLocaleString('fa-IR') }} کد</span>
        <Button variant="ghost" size="sm" :disabled="busy" @click="moreUnits">کدهای بیشتر</Button>
      </div>
    </section>

    <FormDialog v-if="open === 'review'" title="ثبت بررسی انطباق" submit-label="ثبت بررسی" :width="560" @submit="submitReview" @close="open = null">
      <Select v-model:value="rv.supplierId" label="تأمین‌کننده" :options="activeSuppliers" />
      <TextField v-model:value="rv.terms" label="مرجع شرایط ناشر یا توزیع‌کننده" dir="auto" required help="پیوند یا شماره‌ی سندی که اجازه‌ی این روش فروش را نشان می‌دهد." />
      <TextField v-model:value="rv.evidence" label="مدرک یا شماره‌ی پرونده" dir="auto" required />
      <TextField v-model:value="rv.path" label="مسیر تأمین" required placeholder="ناشر → توزیع‌کننده → بیکسی‌شاپ" />
      <Checkbox v-model:checked="rv.psp" label="درگاه پرداخت این دسته‌ی کالا را پذیرفته است" />
      <TextField v-model:value="rv.pspRef" label="مرجع پذیرش درگاه" dir="auto" />
      <TextField v-model:value="rv.restrictions" label="محدودیت‌ها" />
      <TextField v-model:value="rv.due" label="تاریخ بررسی بعدی" dir="ltr" required :input-props="{ type: 'date' }" />
      <p class="po__hint">روش تحویل ({{ FULFILLMENT_LABELS_FA[pkg.fulfillmentType] }})، منطقه و پلتفرم همین بسته در بررسی ثبت می‌شوند.</p>
    </FormDialog>

    <FormDialog v-else-if="open === 'batch'" title="ثبت خرید از تأمین‌کننده" submit-label="ثبت خرید" :width="560" @submit="submitBatch" @close="open = null">
      <Select v-model:value="bt.supplierId" label="تأمین‌کننده" :options="activeSuppliers" />
      <div class="po__field">
        <span class="po__label" aria-hidden="true">ارز خرید</span>
        <SegmentedControl v-model:value="bt.currency" :options="CURRENCIES" label="ارز خرید" />
      </div>
      <TextField v-model:value="bt.paid" :label="usd ? 'مبلغ واقعی پرداخت‌شده (دلار)' : 'مبلغ واقعی پرداخت‌شده (تومان)'" dir="ltr" required :prefix="usd ? '$' : undefined" :error="btErrors.paid" :input-props="{ inputmode: 'decimal', autocomplete: 'off' }" />
      <TextField v-model:value="bt.fees" :label="usd ? 'کارمزد تأمین‌کننده (دلار)' : 'کارمزد تأمین‌کننده (تومان)'" dir="ltr" :prefix="usd ? '$' : undefined" :error="btErrors.fees" :input-props="{ inputmode: 'decimal', autocomplete: 'off' }" />
      <TextField v-model:value="bt.units" label="تعداد واحد دریافتی" dir="ltr" required :error="btErrors.units" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />
      <TextField v-model:value="bt.invoice" label="شماره فاکتور یا مرجع خرید" dir="auto" required :error="btErrors.invoice" />
      <TextField v-model:value="bt.date" label="تاریخ خرید" dir="ltr" :input-props="{ type: 'date' }" />
      <TextField v-if="isCode" v-model:value="bt.codes" label="کدها (هر خط یک کد)" dir="ltr" multiline :rows="6" :error="btErrors.codes" :input-props="{ autocomplete: 'off', spellcheck: 'false' }" help="بعد از ثبت، کدها رمزنگاری می‌شوند و دیگر نمایش داده نمی‌شوند." />
    </FormDialog>

    <FormDialog v-else-if="open === 'adjust'" title="اصلاح موجودی" submit-label="ثبت اصلاح" @submit="submitAdjust" @close="open = null">
      <TextField v-model:value="adj.delta" label="تغییر (مثلاً -2 یا 3)" dir="ltr" required :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />
      <TextField v-model:value="adj.reason" label="دلیل" required />
    </FormDialog>

    <ConfirmDialog v-if="deciding" :title="`${DECISION_FA[deciding.decision]} بررسی ${supplierName(deciding.review.supplierId)}؟`" :confirm-label="DECISION_FA[deciding.decision]" :danger="deciding.decision !== 'approved'" @confirm="decide" @cancel="deciding = null">
      {{ deciding.decision === 'approved' ? 'با تأیید، بسته در صورت داشتن قیمت و موجودی قابل فروش می‌شود. تصمیم شما با نام و زمان ثبت می‌شود.' : 'تصمیم شما با نام و زمان ثبت می‌شود.' }}
    </ConfirmDialog>
    <ConfirmDialog v-if="voiding" title="باطل کردن این کد؟" confirm-label="باطل کردن" danger @confirm="voidUnit" @cancel="voiding = null">
      کد از موجودی خارج می‌شود و برنمی‌گردد.
    </ConfirmDialog>
  </main>
  <PageState v-else :state="state" @retry="retry" />
</template>

<style scoped>
.po__head { display: flex; flex-direction: column; gap: var(--space-1); }
.po__h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.po__h2 { margin: 0; font-size: 15px; line-height: 24px; font-weight: 800; }
.po__card { display: flex; flex-direction: column; gap: var(--space-3); max-width: 960px; padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.po__row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; }
.po__list { margin: 0; padding-inline-start: 20px; font-size: 13px; line-height: 22px; color: var(--fg-2); }
.po__facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-2); margin: 0; }
.po__facts dt { font-size: 12px; color: var(--fg-3); }
.po__facts dd { margin: 0; font-size: 13px; line-height: 22px; font-weight: 700; overflow-wrap: anywhere; }
.po__review { display: flex; flex-direction: column; gap: var(--space-2); padding: 12px; background: var(--surface-2); border-radius: 14px; }
.po__acts { display: flex; align-items: center; gap: var(--space-2); }
.po__hint { margin: 0; font-size: 12px; line-height: 20px; color: var(--fg-3); }
.po__hint a { color: var(--brand-fg); }
.po__scroll { overflow-x: auto; }
.po__table { width: 100%; min-width: 760px; border-collapse: collapse; font-size: 13px; line-height: 20px; }
.po__table th { text-align: start; padding: 8px; background: var(--surface-2); color: var(--fg-2); font-size: 12px; font-weight: 800; }
.po__table td { padding: 8px; border-bottom: 1px solid var(--line); }
.po__units { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.po__field { display: flex; flex-direction: column; gap: 6px; }
.po__label { font-size: 13px; line-height: 20px; font-weight: 700; }
@media (min-width: 1200px) {
  .po__h1 { font-size: 24px; line-height: 36px; }
  .po__card { padding: var(--space-4); border-radius: 20px; }
}
</style>
