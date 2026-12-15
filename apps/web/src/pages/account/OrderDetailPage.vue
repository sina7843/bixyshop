<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { Breadcrumb, Button, DeliveryRow, KeyValueList, Notice, PaymentChip } from '@/ds'
import { useScreen } from '@/fixtures'
import { formatToman } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { copied } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s3-order-detail').default>('s3-order-detail')

useShell(() => ({ nav: null, tab: 3, footer: 'none', cartCount: fx.value?.cartCount ?? null, user: fx.value?.user ?? null }))

const crumbs = computed(() => [
  { label: 'حساب من', to: { name: 'account-orders' } },
  { label: 'سفارش‌ها', to: { name: 'account-orders' } },
  fx.value?.orderNo ?? '',
])

const toman = (n: number) => `${formatToman(n)} تومان`

const pay = computed(() => {
  const p = fx.value?.pay
  if (!p) return []
  return [
    { label: 'مبلغ کل', value: toman(p.total) },
    { label: 'از کیف پول', value: toman(p.fromWallet) },
    { label: 'از درگاه', value: toman(p.fromGateway) },
    { label: 'کد تخفیف', value: p.coupon, ltr: true },
    { label: 'کد پیگیری درگاه', value: p.gatewayRef, ltr: true, copy: true },
  ]
})

// V-04: `?state=login` adds a login-delivery row (staging review state); the server sends «رمز» masked.
type Row = NonNullable<typeof fx.value>['rows'][number]
const rows = computed<Row[]>(() => (!fx.value ? [] : route.query.state === 'login' ? [...fx.value.rows, fx.value.loginRow] : fx.value.rows))

// Customers cannot edit or cancel a placed order: the only action is a support request, which carries the order (C2).
const route = useRoute()
const support = computed(() => ({ name: 'account-support-new', query: { order: String(route.params.orderId ?? '') } }))
</script>

<template>
  <main v-if="fx" class="od">
    <Breadcrumb :items="crumbs" />
    <div class="od__head">
      <div class="od__title">
        <h1>سفارش <bdi class="bx-id">{{ fx.orderNo }}</bdi></h1>
        <p v-if="isDesktop" class="od__meta">{{ fx.meta }}</p>
      </div>
      <PaymentChip :status="fx.payment" />
      <p v-if="!isDesktop" class="od__meta">{{ fx.meta }}</p>
    </div>

    <div class="od__cols">
      <section class="od__rows">
        <h2>ردیف‌ها</h2>
        <DeliveryRow v-for="r in rows" :key="r.index" v-bind="r" />
      </section>

      <aside class="od__side">
        <section class="od__card">
          <h2>پرداخت</h2>
          <KeyValueList @copy="copied" :items="pay" />
        </section>
        <section v-if="isDesktop" class="od__card od__card--help">
          <h2>اصلاح یا لغو</h2>
          <p class="od__card-text">سفارش ثبت‌شده را خودتان ویرایش یا لغو نمی‌کنید. برای اصلاح آی‌دی یا لغو یک ردیف، از پشتیبانی درخواست بدهید.</p>
          <Button variant="secondary" block icon="chat" :to="support">درخواست از پشتیبانی</Button>
        </section>
        <template v-else>
          <Notice tone="info" title="اصلاح یا لغو">سفارش ثبت‌شده را خودتان ویرایش یا لغو نمی‌کنید. برای اصلاح آی‌دی یا لغو یک ردیف، از پشتیبانی درخواست بدهید.</Notice>
          <Button variant="secondary" size="lg" block icon="chat" :to="support">درخواست از پشتیبانی برای این سفارش</Button>
        </template>
      </aside>
    </div>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.od {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: var(--space-4) var(--space-4) var(--space-8);
}
.od__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}
h1 {
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.od__meta {
  flex-basis: 100%;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.od__cols,
.od__side {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.od__rows {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.od__rows h2 {
  font-size: 18px;
  line-height: 28px;
  font-weight: 800;
}
.od__card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.od__card h2 {
  font-size: 16px;
  line-height: 26px;
  font-weight: 800;
}
.od__card-text {
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}

@media (min-width: 1200px) {
  .od {
    width: 100%;
    max-width: 1200px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: var(--space-8) var(--space-8) 64px;
    gap: 24px;
  }
  .od__head {
    gap: 16px;
  }
  .od__title {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  h1 {
    font-size: 28px;
    line-height: 42px;
  }
  .od__meta {
    font-size: 14px;
    line-height: 24px;
  }
  .od__cols {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 24px;
    align-items: flex-start;
  }
  .od__rows {
    flex: 999 1 560px;
    gap: 12px;
  }
  .od__side {
    flex: 1 1 340px;
    min-width: 0;
    gap: 16px;
  }
  .od__card {
    padding: 20px;
  }
  .od__card--help {
    gap: 12px;
  }
}
</style>
