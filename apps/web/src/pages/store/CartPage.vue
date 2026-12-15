<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { Button, BuyBar, CartRow, CouponField, Icon, Notice, OrderSummary, PaymentMethod, VerificationChip } from '@/ds'
import type { PaymentMethodValue } from '@/ds/PaymentMethod.vue'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { asset } from '@/lib/assets'
import { useShell } from '@/lib/shell'
import { theme } from '@/lib/theme'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s2-cart').default>('s2-cart')

useShell(() => ({ tab: 2, footer: 'desktop', cartCount: fx.value?.cartCount ?? null }))

const coupon = ref('')
const method = ref<PaymentMethodValue>('gateway')
const paying = ref(false)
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
type Row = NonNullable<typeof fx.value>['rows'][number]
const rows = computed<Row[]>(() => (!fx.value ? [] : route.query.state === 'login' ? [...fx.value.rows, fx.value.loginRow] : fx.value.rows))

// C13: «افزودن بسته برای اکانت دیگر» opens the package step of the cart's latest game.
const addMoreTo = computed(() => {
  const slug = fx.value?.rows.at(-1)?.slug
  return slug ? { name: 'game', params: { gameSlug: slug }, hash: '#packages' } : { name: 'games' }
})

function editRow(_id: number) {
  // API: none here; opens the row's game page with its package and account preselected (needs the row's game slug from the cart API)
  notConnected('CartPage:editRow')
}
function removeRow(_id: number) {
  // API: DELETE /cart/rows/:id, then reload the cart with the server's totals
  notConnected('CartPage:removeRow')
}
function applyCoupon(_code: string) {
  // API: POST /cart/coupon { code }; the server validates and returns state, message and totals
  notConnected('CartPage:applyCoupon')
}
function removeCoupon() {
  // API: DELETE /cart/coupon, then reload the cart with the server's totals
  notConnected('CartPage:removeCoupon')
}
function changeMethod(_value: PaymentMethodValue) {
  // API: PUT /cart/payment-method; the server returns the wallet / gateway split
  notConnected('CartPage:changeMethod')
}
function pay() {
  // API: POST /checkout (server re-prices, checks verification caps, then redirects to the gateway or /checkout/verify)
  notConnected('CartPage:pay')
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
        <template v-if="isDesktop">
          <Notice tone="warn">{{ fx.desktop.priceNote }}</Notice>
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
