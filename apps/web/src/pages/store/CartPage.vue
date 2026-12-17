<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { Button, BuyBar, CartRow, CouponField, Icon, Notice, OrderSummary, PaymentMethod, VerificationChip } from '@/ds'
import type { PaymentMethodValue } from '@/ds/PaymentMethod.vue'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { ApiError, errorMessage } from '@/lib/api'
import { asset } from '@/lib/assets'
import { kycGate, kycStatus, levelLabel } from '@/lib/kyc'
import { cartGet, cartQuote, cartRemove, checkoutCart, faWhen, toman, walletGet } from '@/lib/orders'
import { useShell } from '@/lib/shell'
import { theme } from '@/lib/theme'
import { isDesktop } from '@/lib/viewport'
import { notConnected, toast } from '@/lib/toast'
import { faDigits } from '@/lib/format'

type Fixture = typeof import('@/fixtures/screens/s2-cart').default
type Row = { id: string | number; slug: string; game: string; pkg: string; cover: string; fields: { label: string; value: string; ltr: boolean }[]; price: number; oldPrice?: number; priceChanged?: boolean }
type Screen = Omit<Fixture, 'rows' | 'loginRow' | 'split' | 'coupon' | 'verification' | 'payment'> & {
  rows: readonly Row[]
  loginRow?: Row
  split?: Fixture['split']
  coupon: { value: string; state: 'idle' | 'applied' | 'error'; message: string }
  verification: { status: 'none' | 'unverified' | 'l1' | 'l2' | 'pending' | 'fix'; text: string }
  payment: { value: PaymentMethodValue; wallet: number }
  live?: { quoteId: string; expiresAt: string }
}

const router = useRouter()

// BIXY-05 loader: the server cart, a fresh signed quote of it (the amounts the customer will pay), the KYC gate on
// that quote (no commitment) and the wallet balance. Every amount is IRR on the wire and toman on screen.
async function load(): Promise<Screen> {
  let lines
  try {
    lines = (await cartGet()).lines
  } catch (e) {
    if (e instanceof ApiError && e.errorCode === 'UNAUTHENTICATED') void router.replace({ name: 'login', query: { next: '/cart' } })
    throw e
  }
  const base = {
    cartCount: lines.length,
    subtitle: `${faDigits(lines.length)} ردیف، یک پرداخت. هر ردیف یک بسته برای یک اکانت است.`,
    coupon: { value: '', state: 'idle' as const, message: '' },
    mobile: { barLabel: `مبلغ کل (${faDigits(lines.length)} ردیف)`, priceNote: '', disclaimer: 'درگاه آزمایشی: هیچ پرداخت واقعی انجام نمی‌شود.' },
    desktop: { priceNote: '', disclaimer: 'درگاه آزمایشی: هیچ پرداخت واقعی انجام نمی‌شود. مبلغ نهایی همین پیش‌فاکتور است.' },
  }
  if (!lines.length) return { ...base, rows: [], verification: { status: 'none', text: '' }, payment: { value: 'gateway', wallet: 0 }, total: 0, lines: [] } as unknown as Screen
  const quote = (await cartQuote()).quote
  const [gate, status, wallet] = [await kycGate(quote.id), await kycStatus(), await walletGet()]
  const unit = new Map(quote.lines.map((l) => [l.packageId, toman(l.unitPriceIrr)]))
  const until = `قیمت‌ها تا ${faWhen(quote.expiresAt)} ثابت‌اند؛ بعد از آن پیش‌فاکتور تازه می‌گیرید.`
  const ev = gate.evaluation
  return {
    ...base,
    rows: lines.map((l) => ({
      id: l.id,
      slug: l.gameSlug,
      game: l.gameName,
      pkg: l.label,
      cover: l.image ?? 'Banners/game-placeholder.png',
      fields: l.fields.map((f) => ({ label: f.label, value: f.value, ltr: /^[\x20-\x7e]+$/.test(f.value) })),
      price: (unit.get(l.packageId) ?? 0) * l.quantity,
    })),
    verification: {
      status: ev.paymentAllowed ? (status.level >= 3 ? 'l2' : status.level === 2 ? 'l1' : 'unverified') : 'pending',
      text: ev.paymentAllowed ? `لازم: ${levelLabel(status.levels, ev.requiredLevel)}، سطح شما کافی است` : `لازم: ${levelLabel(status.levels, ev.requiredLevel)}؛ پیش از پرداخت احراز می‌کنید`,
    },
    payment: { value: 'gateway', wallet: toman(wallet.balanceIrr) },
    total: toman(quote.totalIrr),
    lines: [{ label: `جمع ${faDigits(lines.length)} ردیف`, value: toman(quote.subtotalIrr) }],
    mobile: { ...base.mobile, priceNote: until },
    desktop: { ...base.desktop, priceNote: until },
    live: { quoteId: quote.id, expiresAt: quote.expiresAt },
  } as unknown as Screen
}
const { data: fx, state: screen, retry } = useScreen<Screen>('s2-cart', { load, isEmpty: (d) => !d.rows.length })

useShell(() => ({ tab: 2, footer: 'desktop', cartCount: fx.value?.cartCount ?? null }))

const coupon = ref('')
const method = ref<PaymentMethodValue>('gateway')
const paying = ref(false)
const payError = ref('')
watch(
  fx,
  (d) => {
    if (!d) return
    coupon.value = d.coupon.value
    method.value = d.payment.value
  },
  { immediate: true },
)

const cover = (path: string) => (theme.value === 'dark' && asset(path.replace('.png', '-dark.png'))) || asset(path)

// V-04: `?state=login` adds a login-delivery row (staging review state); the server sends «رمز» masked.
const route = useRoute()
const rows = computed<Row[]>(() => (!fx.value ? [] : route.query.state === 'login' && fx.value.loginRow ? [...fx.value.rows, fx.value.loginRow] : [...fx.value.rows]))

// C13: «افزودن بسته برای اکانت دیگر» opens the package step of the cart's latest game.
const addMoreTo = computed(() => {
  const slug = fx.value?.rows.at(-1)?.slug
  return slug ? { name: 'game', params: { gameSlug: slug }, hash: '#packages' } : { name: 'games' }
})

function editRow(id: string | number) {
  // The row's game page; the customer adds the corrected row and removes this one.
  const r = rows.value.find((x) => x.id === id)
  if (!fx.value?.live || !r) return notConnected('CartPage:editRow')
  void router.push({ name: 'game', params: { gameSlug: r.slug }, hash: '#packages' })
}
async function removeRow(id: string | number) {
  if (!fx.value?.live) return notConnected('CartPage:removeRow')
  try {
    await cartRemove(String(id))
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  }
}
function applyCoupon(_code: string) {
  // Discount codes are not built (BIXY-03 scope note, DECISIONS item 4 unticked).
  notConnected('CartPage:applyCoupon')
}
function removeCoupon() {
  notConnected('CartPage:removeCoupon')
}
function changeMethod(value: PaymentMethodValue) {
  // ponytail: wallet / mixed payment is not built in BIXY-05 (refunds credit the wallet; spending it comes later).
  if (value === 'gateway') return
  if (!fx.value?.live) return notConnected('CartPage:changeMethod')
  toast('پرداخت از کیف پول هنوز فعال نیست؛ از درگاه پرداخت کنید.', 'err')
  method.value = 'gateway'
}
async function pay() {
  if (!fx.value?.live) return notConnected('CartPage:pay')
  paying.value = true
  payError.value = ''
  try {
    const next = await checkoutCart(fx.value.live.quoteId)
    if (next.to.startsWith('/payment/gateway') || next.to.startsWith('/checkout')) await router.push(next.to)
    else location.assign(next.to) // a real PSP page (none is approved)
  } catch (e) {
    if (e instanceof ApiError && (e.errorCode === 'QUOTE_EXPIRED' || e.errorCode === 'QUOTE_CONFIRMATION_REQUIRED' || (e.errorCode === 'CONFLICT' && (e.details as { reason?: string })?.reason === 'CART_CHANGED'))) {
      // Quote expiry asks for re-acceptance: a new quote, shown here, then «ادامه و پرداخت» again.
      await retry()
      payError.value = 'مهلت پیش‌فاکتور تمام شد یا سبد عوض شد. مبلغ تازه را ببینید و دوباره «ادامه و پرداخت» را بزنید.'
    } else payError.value = errorMessage(e)
  } finally {
    paying.value = false
  }
}
</script>

<template>
  <main v-if="fx" class="cart">
    <div class="cart-head">
      <h1>سبد خرید</h1>
      <p>{{ fx.subtitle }}</p>
    </div>

    <div class="cart-cols">
      <section class="cart-rows" aria-label="ردیف‌های سبد">
        <CartRow
          v-for="r in rows"
          :key="r.id"
          :game="r.game"
          :pkg="r.pkg"
          :cover="cover(r.cover)"
          :fields="r.fields"
          :price="r.price"
          :old-price="r.oldPrice"
          :price-changed="r.priceChanged"
          @edit="editRow(r.id)"
          @remove="removeRow(r.id)"
        />
        <div v-if="isDesktop" class="cart-add">
          <Icon name="plus" :size="18" />
          <RouterLink :to="addMoreTo" class="cart-add__link">افزودن بسته برای اکانت دیگر</RouterLink>
        </div>
      </section>

      <aside class="cart-side" aria-label="پرداخت">
        <CouponField v-model:value="coupon" :state="fx.coupon.state" :message="fx.coupon.message" @apply="applyCoupon" @remove="removeCoupon" />
        <div class="cart-verify">
          <div class="cart-verify__text">
            <b class="cart-verify__title">احراز برای این سبد</b>
            <span class="cart-verify__desc">{{ fx.verification.text }}</span>
          </div>
          <VerificationChip :status="fx.verification.status" />
        </div>
        <section class="cart-pay">
          <h2>روش پرداخت</h2>
          <PaymentMethod v-model:value="method" :wallet-balance="fx.payment.wallet" :total="fx.total" @change="changeMethod" />
        </section>
        <OrderSummary :lines="fx.lines" :total="fx.total" :split="fx.split" />
        <p v-if="payError" class="cart-note cart-note--err" role="alert">{{ payError }}</p>
        <template v-if="isDesktop">
          <Notice v-if="fx.desktop.priceNote" tone="warn">{{ fx.desktop.priceNote }}</Notice>
          <Button variant="primary" size="lg" icon="lock" block :loading="paying" @click="pay">ادامه و پرداخت</Button>
        </template>
        <p class="cart-note">{{ isDesktop ? fx.desktop.disclaimer : fx.mobile.disclaimer }}</p>
      </aside>
    </div>

    <Teleport v-if="!isDesktop" defer to="#bx-bottom-slot">
      <BuyBar :label="fx.mobile.barLabel" :amount="fx.total" action="ادامه و پرداخت" icon="lock" :note="fx.mobile.priceNote" :loading="paying" @action="pay" />
    </Teleport>
  </main>
  <PageState v-else :state="screen" :empty="{ title: 'سبد خرید خالی است', text: 'بسته‌ای که انتخاب کنید اینجا می‌آید.', action: { label: 'دیدن بازی‌ها', to: '/games' } }" @retry="retry" />
</template>

<style scoped>
.cart {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding: 16px 16px 32px;
}
.cart-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cart-head h1 {
  margin: 0;
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.cart-head p {
  margin: 0;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.cart-cols,
.cart-side {
  display: flex;
  flex-direction: column;
  gap: 24px;
  min-width: 0;
}
.cart-rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.cart-add {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 4px 0;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.cart-add__link {
  color: var(--brand-fg);
  font-weight: 700;
  text-decoration: none;
}
.cart-verify {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.cart-verify__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.cart-verify__title {
  font-size: 14px;
  line-height: 22px;
  font-weight: 800;
}
.cart-verify__desc {
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.cart-pay {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cart-pay h2 {
  margin: 0;
  font-size: 18px;
  line-height: 28px;
  font-weight: 800;
}
.cart-note.cart-note--err {
  color: var(--err);
  font-weight: 700;
}
.cart-note {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}

/* Tablet: the summary sits beside the rows. */
@media (min-width: 768px) {
  .cart-cols {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-start;
  }
  .cart-rows {
    flex: 999 1 320px;
  }
  .cart-side {
    flex: 1 1 340px;
  }
}

@media (min-width: 1200px) {
  .cart {
    width: 100%;
    max-width: 1200px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: 32px 32px 64px;
  }
  .cart-head h1 {
    font-size: 28px;
    line-height: 40px;
  }
  .cart-head p {
    font-size: 14px;
    line-height: 24px;
  }
  .cart-rows {
    flex: 999 1 560px;
    gap: 12px;
  }
  .cart-side {
    flex: 1 1 380px;
    gap: 16px;
    padding: 24px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 28px;
    box-shadow: var(--shadow-card);
  }
  .cart-verify {
    padding: 12px 14px;
    background: var(--surface-2);
    border: 0;
    border-radius: 14px;
  }
  .cart-verify__title {
    font-size: 13px;
  }
  .cart-verify__desc {
    color: var(--fg-2);
  }
  .cart-pay h2 {
    font-size: 16px;
    line-height: 26px;
  }
  .cart-note {
    text-align: center;
  }
}
</style>
