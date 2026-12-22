<script setup lang="ts">
// ST-01: what a screen shows while it has no data to draw: the DS Skeleton only while a request is in flight
// (`loading`), otherwise an EmptyState for `empty` (ST-03 copy per list), `error` (with «تلاش دوباره») or
// `unavailable` (no API in this build yet). Store and account pages go back home, admin pages to the dashboard.
import { computed, inject } from 'vue'
import { useRoute, type RouteLocationRaw } from 'vue-router'
import { Button, EmptyState, Skeleton } from '@/ds'
import { screenErrorKey, type ScreenState } from '@/fixtures'
import { ApiError } from '@/lib/api'

export interface EmptyCopy {
  title: string
  text?: string
  action?: { label: string; to: RouteLocationRaw; icon?: string }
}

const props = defineProps<{ state: ScreenState; empty?: EmptyCopy }>()
defineEmits<{ retry: [] }>()

const route = useRoute()
const isAdmin = computed(() => route.path.startsWith('/admin'))
// ST-03: «هنوز موردی ثبت نشده» is the admin default; store screens without their own copy say the same.
const emptyCopy = computed<EmptyCopy>(() => props.empty ?? { title: 'هنوز موردی ثبت نشده' })

// QA-07: only a network failure or a timeout is a connection problem. A missing item (404) gets its own state, any
// other answer shows the server's own Persian message; both offer a way out, since a retry alone may never succeed.
const screenError = inject(screenErrorKey, null)
const answer = computed(() => {
  const e = screenError?.value
  return e instanceof ApiError && e.errorCode !== 'NETWORK' ? e : null
})
const wayOut = computed(() =>
  isAdmin.value ? { label: 'داشبورد', to: '/admin' } : route.path.startsWith('/account') ? { label: 'سفارش‌های من', to: '/account/orders' } : route.path.startsWith('/checkout') ? { label: 'بازگشت به سبد', to: '/cart' } : { label: 'دیدن بازی‌ها', to: '/games' },
)
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: ST-01 -->
  <main v-if="state === 'loading'" class="pg-state" aria-busy="true">
    <h1 class="bx-sr">در حال بارگذاری</h1>
    <Skeleton width="45%" :height="32" />
    <Skeleton :height="120" :radius="20" />
    <Skeleton :height="120" :radius="20" />
    <Skeleton width="70%" :height="20" />
  </main>
  <main v-else class="pg-state pg-state--msg">
    <!-- DESIGN REVIEW NEEDED: QA-07 -->
    <EmptyState v-if="state === 'error' && answer?.status === 404" description="شاید نشانی عوض شده یا اشتباه وارد شده باشد.">
      <template #title><h1 class="pg-state__title">پیدا نشد</h1></template>
      <template #action><Button variant="secondary" :to="wayOut.to">{{ wayOut.label }}</Button></template>
    </EmptyState>
    <EmptyState v-else-if="state === 'error' && answer" :description="answer.messageFa">
      <template #title><h1 class="pg-state__title">بارگذاری نشد</h1></template>
      <template #action>
        <div class="pg-state__acts">
          <Button variant="secondary" icon="refresh" @click="$emit('retry')">تلاش دوباره</Button>
          <Button variant="ghost" :to="wayOut.to">{{ wayOut.label }}</Button>
        </div>
      </template>
    </EmptyState>
    <EmptyState v-else-if="state === 'error'" description="اتصال را بررسی کنید و دوباره امتحان کنید.">
      <template #title><h1 class="pg-state__title">بارگذاری نشد</h1></template>
      <template #action><Button variant="secondary" icon="refresh" @click="$emit('retry')">تلاش دوباره</Button></template>
    </EmptyState>
    <EmptyState v-else-if="state === 'empty'" :description="emptyCopy.text">
      <template #title><h1 class="pg-state__title">{{ emptyCopy.title }}</h1></template>
      <template v-if="emptyCopy.action || $slots.action" #action>
        <slot name="action">
          <Button v-if="emptyCopy.action" variant="secondary" :icon="emptyCopy.action.icon" :to="emptyCopy.action.to">{{ emptyCopy.action.label }}</Button>
        </slot>
      </template>
    </EmptyState>
    <EmptyState v-else description="به‌زودی فعال می‌شود.">
      <template #title><h1 class="pg-state__title">این بخش هنوز آماده نیست</h1></template>
      <template #action>
        <Button v-if="isAdmin" variant="secondary" icon="home" to="/admin">داشبورد</Button>
        <Button v-else variant="secondary" icon="home" to="/">بازگشت به خانه</Button>
      </template>
    </EmptyState>
  </main>
</template>

<style scoped>
.pg-state {
  /* basis 0 so it also fits beside the sidebar in the admin row layout */
  flex: 1 1 0%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  width: 100%;
  max-width: var(--content-max);
  margin: 0 auto;
  padding: var(--space-4);
  box-sizing: border-box;
}
.pg-state--msg { justify-content: center; padding-block: var(--space-8); }
.pg-state__acts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); }
.pg-state__title { margin: 0; font: inherit; }
</style>
