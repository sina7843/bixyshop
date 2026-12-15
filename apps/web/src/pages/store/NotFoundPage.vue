<script setup lang="ts">
// s4-not-found. Static copy lives here (C1): it renders in production too, where fixtures are compiled out.
import { Button, EmptyState } from '@/ds'
import { useScreenData } from '@/fixtures'
import { asset } from '@/lib/assets'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'

const fx = useScreenData<typeof import('@/fixtures/screens/s4-not-found').default>('s4-not-found')

// The mobile board has no TabBar; neither board draws a footer.
useShell(() => ({ nav: null, tab: false, footer: 'none', cartCount: fx.value?.cartCount ?? null }))
</script>

<template>
  <main class="nf">
    <h1 class="bx-sr">صفحه پیدا نشد</h1>
    <EmptyState
      :size="isDesktop ? 'lg' : 'md'"
      :image="asset('States/not-found.png')"
      title="این صفحه پیدا نشد"
      description="شاید آدرس عوض شده یا اشتباه تایپ شده باشد. از خانه یا جست‌وجو، بازی‌تان را پیدا کنید."
    />
    <div class="nf__actions">
      <Button variant="secondary" size="lg" :block="!isDesktop" icon="home" :to="{ name: 'home' }">رفتن به خانه</Button>
      <!-- ponytail: no search route in the router yet; goes home (header search) until one exists -->
      <Button variant="ghost" :size="isDesktop ? 'lg' : 'md'" :block="!isDesktop" icon="search" :to="{ name: 'home' }">جست‌وجوی بازی</Button>
    </div>
  </main>
</template>

<style scoped>
.nf {
  /* ponytail: StoreLayout's .store__grow spacer also grows by 1 and would take half the free height; outweigh it so the state centres like the board. Back to 1 once the layout drops the spacer for footer-less pages. */
  flex-grow: 9999;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-4, 16px);
  padding: 16px 20px 32px;
}
.nf__actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
@media (min-width: 1200px) {
  .nf {
    width: 100%;
    max-width: 560px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: 48px 32px;
    gap: 20px;
  }
  .nf__actions {
    flex-direction: row;
    justify-content: center;
    flex-wrap: wrap;
  }
}
</style>
