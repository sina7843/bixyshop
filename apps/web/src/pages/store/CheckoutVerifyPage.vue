<!-- s3-checkout-verify-cart-cap, s3-checkout-verify-account-cap (C03, P03): verification gate before payment. -->
<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { orderResume, paymentStart } from '@/lib/orders'
import PageState from '@/components/PageState.vue'
import { Button, Checkbox, Icon, LevelCard, Notice, OrderSummary, ProgressSteps, StatusChip, TextField } from '@/ds'
import { useScreen } from '@/fixtures'
import { formatToman } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'
import { errorMessage } from '@/lib/api'
import { irrToToman, kycGate, kycStart, kycStatus, levelLabel, type GateEvaluation } from '@/lib/kyc'
import { PAYMENT_METHODS, REQUEST_STATUS_FA, type KycStatusDto } from '@bixyshop/shared'
import type { AccountTotal } from '@/fixtures/screens/s3-checkout-verify-cart-cap'

type Screen = typeof import('@/fixtures/screens/s3-checkout-verify-cart-cap').default & { live?: { evaluation: GateEvaluation; status: KycStatusDto } }

const route = useRoute()
const toman = (irr: string | null | undefined) => Number(irrToToman(irr) ?? 0)

// BIXY-04 loader: the gate on the customer's quote (`?quote=`), POST /api/kyc/gate, and the verification status.
// The server re-checks the quote (price, stock, sale gate) and decides; payment itself is BIXY-05.
async function load(): Promise<Screen> {
  const quoteId = typeof route.query.quote === 'string' ? route.query.quote : ''
  if (!quoteId) throw new Error('no quote')
  const [{ evaluation: ev, quote }, status] = [await kycGate(quoteId), await kycStatus()]
  const deciding = ev.matched.find((m) => m.key === ev.deciding)
  let accountTotal: AccountTotal | null = null
  if (ev.deciding?.startsWith('limits.account')) {
    const prev = toman(ev.amounts.previousAccountIrr)
    const cart = toman(ev.amounts.cartTotalIrr)
    const sum = prev + cart
    accountTotal = {
      cap: toman(deciding?.conditions[0]?.threshold ?? '0'),
      capNote: '',
      previousLabel: 'خریدهای قبلی (از ابتدای عضویت)',
      previous: prev,
      previousPercent: sum ? Math.round((prev * 100) / sum) : 0,
      cart,
      cartPercent: sum ? 100 - Math.round((prev * 100) / sum) : 0,
      sum,
    }
  }
  const pending = status.request && (status.request.status === 'manual_review' || status.request.status === 'provider_pending')
  const needsCode = ev.outcome === 'KYC_REQUIRED' && ev.requiredLevel >= 2 && ev.currentLevel < 2 && status.canRequest.includes(2)
  return {
    cartCount: quote.lines.length,
    user: 'حساب من',
    flow: [
      { title: 'سبد', state: 'done' },
      { title: 'ورود', state: 'done' },
      { title: 'احراز (این خرید)', state: ev.paymentAllowed ? 'done' : 'current' },
      { title: 'پرداخت', state: ev.paymentAllowed ? 'current' : 'todo' },
    ],
    level: {
      current: levelLabel(status.levels, ev.currentLevel),
      required: levelLabel(status.levels, ev.requiredLevel),
      reason: ev.messageFa ?? 'احراز فعلی شما برای این خرید کافی است.',
      steps: [
        { title: 'اطلاعات هویتی', state: pending ? 'done' : ev.paymentAllowed ? 'done' : 'current', note: 'کد ملی و رضایت شما' },
        { title: 'بررسی', state: pending ? 'current' : ev.paymentAllowed ? 'done' : 'todo', note: 'بررسی خودکار یا به‌دست همکار' },
        { title: 'نتیجه و ادامه پرداخت', state: ev.paymentAllowed ? 'current' : 'todo' },
      ],
    },
    allPurchasesReason: ev.messageFa ?? '',
    accountTotal,
    fieldsNote: status.mock ? 'حالت آزمایشی: کد ملی واقعی وارد نکنید' : 'پیش‌نویس، در انتظار تأیید',
    fields: needsCode ? [{ key: 'nationalId', label: 'کد ملی', placeholder: '۱۰ رقم', dir: 'ltr', required: true, help: 'فقط ارقام، بدون خط تیره.' }] : [],
    upload: { label: '', hint: '', accept: '' },
    fallbackNote: 'اگر سرویس احراز در دسترس نباشد، درخواست را همکار بررسی می‌کند.',
    summary: { lines: [{ label: `جمع ${quote.lines.length.toLocaleString('fa-IR')} ردیف`, value: toman(quote.subtotalIrr) }], total: toman(quote.totalIrr) },
    live: { evaluation: ev, status },
  }
}
const { data: fx, state: screen, retry } = useScreen<Screen>(
  () => (route.query.reason === 'account-cap' ? 's3-checkout-verify-account-cap' : 's3-checkout-verify-cart-cap'),
  { load },
)
const live = computed(() => fx.value?.live ?? null)

// BIXY-05: the held order (`?order=`) re-runs the gate on the server; only then the gateway opens.
const router = useRouter()
const orderId = computed(() => (typeof route.query.order === 'string' ? route.query.order : ''))
const canPay = computed(() => !!orderId.value && !!live.value?.evaluation.paymentAllowed)
/** The method chosen in the cart (`?pay=`). */
const method = computed(() => PAYMENT_METHODS.find((m) => m === route.query.pay))
const paying = ref(false)
async function payNow() {
  paying.value = true
  formError.value = ''
  try {
    const { order } = await orderResume(orderId.value)
    if (order.status === 'QUOTE_EXPIRED') {
      formError.value = 'مهلت این پیش‌فاکتور تمام شد. از سبد دوباره «ادامه و پرداخت» را بزنید تا قیمت تازه را ببینید.'
      return
    }
    if (order.status !== 'PAYMENT_PENDING' && order.status !== 'PAYMENT_FAILED') {
      formError.value = 'احراز این خرید هنوز کامل نیست.'
      return
    }
    await router.push((await paymentStart(order.id, method.value)).redirectUrl)
  } catch (e) {
    formError.value = errorMessage(e)
  } finally {
    paying.value = false
  }
}

useShell(() => ({ tab: 2, cartCount: fx.value?.cartCount ?? null, user: fx.value?.user ?? null }))

const values = reactive<Record<string, string>>({})
const errors = reactive<Record<string, string>>({})
const fileInput = ref<HTMLInputElement>()
const fileName = ref('')
const fileError = ref(false)
const sending = ref(false)
const consent = ref(false)
const formError = ref('')

function onFile(e: Event) {
  fileName.value = (e.target as HTMLInputElement).files?.[0]?.name ?? ''
  if (fileName.value) fileError.value = false
}

async function submit() {
  if (!fx.value) return
  for (const f of fx.value.fields) errors[f.key] = f.required && !values[f.key]?.trim() ? `${f.label} را وارد کنید` : ''
  if (!live.value) {
    fileError.value = !fileName.value
    if (fileError.value || fx.value.fields.some((f) => errors[f.key])) return
    // Design fixture only: ID images are not collected (DECISIONS 2026-12-15).
    return notConnected('CheckoutVerifyPage:submit')
  }
  formError.value = consent.value ? '' : 'برای ادامه، رضایت خود را تأیید کنید.'
  if (formError.value || fx.value.fields.some((f) => errors[f.key])) return
  sending.value = true
  try {
    await kycStart({ level: 2, nationalCode: values.nationalId ?? '' }, live.value.status.consent.version, live.value.evaluation.id)
    await retry()
  } catch (e) {
    formError.value = errorMessage(e)
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <main v-if="fx" class="vf">
    <ProgressSteps v-if="!isDesktop" compact :steps="fx.flow" />
    <div class="vf__head">
      <div class="vf__intro">
        <h1>پیش از پرداخت، احراز هویت لازم است</h1>
        <p>ورود شما فقط با کد یک‌بارمصرف بود و برای این خرید کافی نیست. پرداخت تا تأیید احراز شروع نمی‌شود؛ سبد و قیمت‌ها حفظ می‌شوند.</p>
      </div>
      <div v-if="isDesktop" class="vf__flow"><ProgressSteps compact :steps="fx.flow" /></div>
    </div>

    <div class="vf__cols">
      <div class="vf__main">
        <LevelCard
          :current="fx.level.current"
          :required="fx.level.required"
          :reason="route.query.reason === 'all-purchases' ? fx.allPurchasesReason : fx.level.reason"
          :steps="fx.level.steps"
        />

        <section v-if="fx.accountTotal" class="vf__total">
          <div class="vf__total-head">
            <h2>مجموع خرید حساب</h2>
            <span class="vf__small">سقف حساب: {{ formatToman(fx.accountTotal.cap) }} تومان {{ fx.accountTotal.capNote }}</span>
          </div>
          <div class="vf__bar" aria-hidden="true">
            <div class="is-prev" :style="{ width: fx.accountTotal.previousPercent + '%' }"></div>
            <div class="is-cart" :style="{ width: fx.accountTotal.cartPercent + '%' }"></div>
          </div>
          <div class="vf__legend">
            <div><span class="vf__dot is-prev"></span><span class="vf__legend-label">{{ fx.accountTotal.previousLabel }}</span><b>{{ formatToman(fx.accountTotal.previous) }} تومان</b></div>
            <div><span class="vf__dot is-cart"></span><span class="vf__legend-label">این سبد</span><b>{{ formatToman(fx.accountTotal.cart) }} تومان</b></div>
          </div>
          <p class="vf__small">خریدهای قبلی شما مشکلی نداشتند. با این سبد مجموع به {{ formatToman(fx.accountTotal.sum) }} تومان می‌رسد و از سقف حساب می‌گذرد.</p>
        </section>

        <section class="vf__form">
          <div class="vf__form-head">
            <h2>اطلاعات هویتی</h2>
            <StatusChip tone="neutral" icon="clock" size="sm">{{ fx.fieldsNote }}</StatusChip>
          </div>
          <template v-if="live">
            <Notice v-if="live.evaluation.paymentAllowed" tone="ok" title="احراز این خرید کامل است">پرداخت در مرحله‌ی بعد انجام می‌شود؛ پیش از آن قیمت و نیاز به احراز یک بار دیگر بررسی می‌شود.</Notice>
            <Notice v-else-if="live.evaluation.outcome === 'REVIEW_REQUIRED'" tone="warn" title="بررسی همکار لازم است">این خرید پیش از پرداخت به‌دست همکار بررسی می‌شود. سبد و قیمت حفظ می‌شوند؛ برای پیگیری با پشتیبانی تماس بگیرید.</Notice>
            <Notice v-else-if="live.status.request && !fx.fields.length" tone="info" :title="REQUEST_STATUS_FA[live.status.request.status]">
              {{ live.status.request.message ?? '' }} وضعیت را در «احراز هویت» حساب خود هم می‌بینید.
            </Notice>
            <Notice v-else-if="!fx.fields.length" tone="info" title="احراز سطح بالاتر">برای این سطح از صفحه‌ی «احراز هویت» حساب خود درخواست بفرستید.</Notice>
          </template>
          <div class="vf__fields">
            <TextField
              v-for="f in fx.fields"
              :key="f.key"
              v-model:value="values[f.key]"
              :label="f.label"
              :placeholder="f.placeholder"
              :dir="f.dir"
              :required="f.required"
              :help="f.help"
              :error="errors[f.key] || undefined"
            />
          </div>
          <template v-if="live && fx.fields.length">
            <p class="vf__small">{{ live.status.consent.purposeFa }} {{ live.status.consent.retentionFa }}</p>
            <Checkbox v-model:checked="consent" label="با بررسی هویت برای همین منظور موافقم." description="متن رضایت پیش‌نویس است و در انتظار تأیید حقوقی." />
          </template>
          <p v-if="formError" class="vf__upload-err" role="alert">{{ formError }}</p>
          <div v-if="!live" class="vf__upload">
            <span id="vf-upload-label" class="vf__upload-label">{{ fx.upload.label }}</span>
            <input ref="fileInput" class="bx-sr" type="file" tabindex="-1" aria-hidden="true" :accept="fx.upload.accept" @change="onFile" />
            <button type="button" class="vf__drop" aria-describedby="vf-upload-label" @click="fileInput?.click()">
              <Icon name="upload" :size="22" />
              <span class="vf__drop-act">انتخاب تصویر</span>
              <span class="vf__drop-hint" :dir="fileName ? 'auto' : undefined">{{ fileName || fx.upload.hint }}</span>
            </button>
            <span v-if="fileError" class="vf__upload-err" role="alert">{{ fx.upload.label }} را انتخاب کنید</span>
          </div>
          <Notice tone="info">
            اطلاعاتی که قبلاً تأیید شده، دوباره پرسیده نمی‌شود.<template v-if="isDesktop"> اگر سرویس احراز موقتاً پاسخ ندهد، این به معنی رد هویت شما نیست.</template>
          </Notice>
          <div v-if="isDesktop" class="vf__actions">
            <Button v-if="!live || fx.fields.length" variant="primary" size="lg" icon="shield" :loading="sending" @click="submit">ارسال برای بررسی</Button>
            <Button variant="ghost" size="lg" icon="chevron-right" to="/cart">بازگشت به سبد</Button>
          </div>
        </section>

        <template v-if="!isDesktop">
          <div class="vf__actions">
            <Button v-if="!live || fx.fields.length" variant="primary" size="lg" block icon="shield" :loading="sending" @click="submit">ارسال برای بررسی</Button>
            <Button v-if="canPay" variant="primary" size="lg" block icon="lock" :loading="paying" @click="payNow">ادامه و پرداخت</Button>
            <Button variant="ghost" block icon="chevron-right" to="/cart">بازگشت به سبد</Button>
          </div>
          <p class="vf__small vf__center">اگر سرویس احراز موقتاً پاسخ ندهد، این به معنی رد هویت شما نیست. {{ fx.fallbackNote }}</p>
        </template>
      </div>

      <aside v-if="isDesktop" class="vf__aside">
        <OrderSummary :lines="fx.summary.lines" :total="fx.summary.total" />
        <Button :variant="canPay ? 'primary' : 'secondary'" size="lg" block icon="lock" :disabled="!canPay" :loading="paying" :disabled-reason="live?.evaluation.paymentAllowed ? 'از سبد خرید پرداخت کنید' : 'بعد از تأیید احراز فعال می‌شود'" @click="payNow">پرداخت</Button>
        <p class="vf__small vf__center">بعد از تأیید، قیمت زنده و نیاز به احراز یک بار دیگر بررسی می‌شود و بعد به پرداخت می‌روید.</p>
      </aside>
    </div>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.vf {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 16px 16px 32px;
  /* Design source sets font-family: var(--font-sans) on the page root, so page-owned text (not DS components) uses Ravi digits. */
  font-family: var(--font-sans);
}
.vf__intro {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.vf h1 {
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.vf__intro p {
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.vf__cols,
.vf__main {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
.vf__total,
.vf__form {
  display: flex;
  flex-direction: column;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.vf__total {
  gap: 12px;
}
.vf__form {
  gap: 16px;
}
.vf__total-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.vf__total-head h2 {
  font-size: 16px;
  line-height: 26px;
  font-weight: 800;
}
.vf__small {
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.vf__center {
  text-align: center;
}
.vf__bar {
  display: flex;
  height: 12px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
}
.is-prev {
  background: var(--brand);
}
.is-cart {
  background: var(--warn);
}
.vf__legend {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 13px;
  line-height: 22px;
}
.vf__legend > div {
  display: flex;
  align-items: center;
  gap: 8px;
}
.vf__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
.vf__legend-label {
  color: var(--fg-2);
  flex-grow: 1;
}
.vf__form-head {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.vf__form-head h2 {
  font-size: 18px;
  line-height: 28px;
  font-weight: 800;
}
.vf__fields {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.vf__upload {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.vf__upload-label {
  font-size: 13px;
  line-height: 20px;
  font-weight: 700;
}
.vf__drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 20px;
  border: 1.5px dashed var(--line-strong);
  border-radius: 14px;
  background: var(--surface-2);
  color: var(--fg-2);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.vf__drop-act {
  font-weight: 700;
  color: var(--brand-fg);
}
.vf__drop-hint {
  font-size: 12px;
  color: var(--fg-3);
}
.vf__upload-err {
  font-size: 12px;
  line-height: 20px;
  color: var(--err);
}
.vf__actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

@media (min-width: 1200px) {
  .vf {
    width: 100%;
    max-width: 1200px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: 32px 32px 64px;
    gap: 24px;
  }
  .vf__head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }
  .vf h1 {
    font-size: 28px;
    line-height: 42px;
  }
  .vf__intro p {
    font-size: 14px;
    line-height: 24px;
  }
  .vf__flow {
    width: 420px;
    max-width: 100%;
  }
  .vf__cols {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 24px;
    align-items: flex-start;
  }
  .vf__main {
    flex: 999 1 560px;
  }
  .vf__form {
    gap: 18px;
    padding: 24px;
  }
  .vf__form-head {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .vf__fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
  }
  .vf__drop {
    flex-direction: row;
    justify-content: center;
    gap: 10px;
    padding: 18px;
  }
  .vf__actions {
    flex-direction: row;
    flex-wrap: wrap;
  }
  .vf__aside {
    flex: 1 1 360px;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 24px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 28px;
  }
}
</style>
