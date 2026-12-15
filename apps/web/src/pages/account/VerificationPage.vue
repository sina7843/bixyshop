<script setup lang="ts">
// s4-account-verification (C03): current caps, the levels and the upgrade form for the next level.
import { computed, ref } from 'vue'
import PageState from '@/components/PageState.vue'
import { Button, Icon, LevelCard, StatusChip, TextField, VerificationChip } from '@/ds'
import { useScreen } from '@/fixtures'
import { formatToman } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s4-account-verification').default>('s4-account-verification')

useShell(() => ({ tab: 4, user: fx.value?.user ?? null, cartCount: fx.value?.cartCount ?? null }))

const board = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile) : null))

const fileInput = ref<HTMLInputElement | null>(null)
const photo = ref<File | null>(null)
const sending = ref(false)

function onPick(e: Event) {
  photo.value = (e.target as HTMLInputElement).files?.[0] ?? null
}

function submit() {
  if (!photo.value) return fileInput.value?.click()
  // API: POST /account/verification (level-2 documents) — the result arrives by SMS; no outcome is faked here.
  notConnected('VerificationPage:submit')
}
</script>

<template>
  <main v-if="fx && board" class="acct-page">
    <div v-if="isDesktop" class="vf-head">
      <div class="vf-head__text">
        <h1 class="vf-h1">احراز هویت</h1>
        <p class="vf-intro">{{ board.intro }}</p>
      </div>
      <VerificationChip :status="fx.verification" />
    </div>
    <section v-else class="vf-card vf-status">
      <div class="vf-between">
        <h2 class="vf-h2">وضعیت احراز</h2>
        <VerificationChip :status="fx.verification" />
      </div>
      <p class="vf-intro">{{ board.intro }}</p>
    </section>

    <section class="vf-sec vf-sec--caps">
      <div class="vf-between vf-between--base">
        <h2 class="vf-h2">سقف‌های فعلی شما</h2>
        <span class="vf-hint">{{ board.capsHint }}</span>
      </div>
      <div class="vf-grid">
        <div class="vf-card vf-cap vf-cap--cart">
          <div class="vf-cap__row">
            <span class="vf-cap__icon"><Icon name="receipt" :size="18" /></span>
            <div class="vf-cap__text"><b>سقف یک خرید</b><span>بیشترین مبلغ هر سبد</span></div>
            <b v-if="!isDesktop" class="vf-cap__amount">{{ formatToman(fx.cartCap) }} <span>تومان</span></b>
          </div>
          <template v-if="isDesktop">
            <b class="vf-cap__big">{{ formatToman(fx.cartCap) }} <span>تومان</span></b>
            <span class="vf-cap__note">{{ fx.cartCapNote }}</span>
          </template>
        </div>
        <div class="vf-card vf-cap">
          <div class="vf-cap__row">
            <span class="vf-cap__icon"><Icon name="layers" :size="18" /></span>
            <div class="vf-cap__text"><b>سقف مجموع خرید حساب</b><span>جمع همه خریدهای این حساب</span></div>
            <b class="vf-cap__amount">{{ formatToman(fx.accountCap) }} <span>تومان</span></b>
          </div>
          <div class="vf-bar" aria-hidden="true"><div :style="{ width: fx.accountUsedPercent + '%' }"></div></div>
          <div class="vf-used">
            <span>خریدشده: <b>{{ formatToman(fx.accountUsed) }}</b></span>
            <span>باقی‌مانده: <b>{{ formatToman(fx.accountLeft) }}</b></span>
          </div>
        </div>
      </div>
    </section>

    <section class="vf-sec vf-sec--levels">
      <h2 class="vf-h2">سطح‌ها</h2>
      <div class="vf-grid">
        <div v-for="lv in fx.levels" :key="lv.title" class="vf-card vf-level">
          <div class="vf-between">
            <b class="vf-level__title">{{ lv.title }}</b>
            <StatusChip :tone="lv.tone" :icon="lv.icon" size="sm">{{ lv.state }}</StatusChip>
          </div>
          <span class="vf-level__needs">{{ lv.needs }}</span>
          <span class="vf-level__limits">{{ lv.limits }}</span>
        </div>
      </div>
    </section>

    <div class="vf-grid vf-grid--start">
      <LevelCard :current="fx.current" :required="fx.required" :reason="fx.reason" :steps="fx.levelSteps" />
      <section class="vf-card vf-up">
        <div class="vf-up__head">
          <h2 class="vf-h2">{{ fx.upgrade.title }}</h2>
          <StatusChip tone="neutral" icon="clock" size="sm">{{ fx.upgrade.chip }}</StatusChip>
        </div>
        <TextField :label="fx.upgrade.nameLabel" :value="fx.upgrade.name" read-only :locked-reason="fx.upgrade.nameLocked" />
        <div class="vf-photo">
          <span id="vf-photo-label" class="vf-photo__label">{{ fx.upgrade.photoLabel }}</span>
          <input ref="fileInput" class="bx-sr" type="file" accept="image/jpeg,image/png" tabindex="-1" aria-labelledby="vf-photo-label" @change="onPick" />
          <button type="button" class="vf-photo__btn" aria-describedby="vf-photo-label" @click="fileInput?.click()">
            <Icon name="upload" :size="22" />
            <span class="vf-photo__cta">انتخاب تصویر</span>
            <span v-if="photo" class="vf-photo__hint" dir="auto">{{ photo.name }}</span>
            <span v-else class="vf-photo__hint">{{ fx.upgrade.photoHint }}</span>
          </button>
        </div>
        <Button variant="primary" size="lg" block icon="shield" :loading="sending" @click="submit">ارسال برای بررسی</Button>
        <p v-if="isDesktop" class="vf-note">{{ fx.upgrade.note }}</p>
      </section>
    </div>
    <p v-if="!isDesktop" class="vf-note vf-note--center">{{ fx.upgrade.note }}</p>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.vf-card {
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.vf-status { gap: 12px; padding: 16px; }
.vf-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.vf-head__text { display: flex; flex-direction: column; gap: 4px; }
.vf-h1 { font-size: 24px; line-height: 36px; font-weight: 900; }
.vf-h2 { font-size: 18px; line-height: 28px; font-weight: 800; }
.vf-intro { font-size: 13px; line-height: 22px; color: var(--fg-2); }
.vf-between { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.vf-between--base { align-items: baseline; }
.vf-hint { font-size: 12px; color: var(--fg-3); }

.vf-sec { display: flex; flex-direction: column; gap: 12px; }
.vf-sec--levels { gap: 10px; }
.vf-grid { display: flex; flex-direction: column; gap: 12px; }
.vf-sec--levels .vf-grid { gap: 10px; }
.vf-grid--start { gap: 18px; }

.vf-cap { gap: 12px; padding: 16px; }
.vf-cap--cart { gap: 10px; }
.vf-cap__row { display: flex; align-items: center; gap: 10px; }
.vf-cap__icon {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: var(--brand-soft);
  color: var(--brand-fg);
  display: grid;
  place-items: center;
  flex: none;
}
.vf-cap__text { display: flex; flex-direction: column; flex-grow: 1; }
.vf-cap__text b { font-size: 14px; line-height: 22px; font-weight: 800; }
.vf-cap__text span { font-size: 12px; line-height: 18px; color: var(--fg-3); }
.vf-cap__amount { font-size: 15px; font-weight: 900; }
.vf-cap__amount span { font-size: 11px; font-weight: 500; color: var(--fg-3); }
.vf-cap__big { font-size: 22px; line-height: 34px; font-weight: 900; }
.vf-cap__big span { font-size: 12px; font-weight: 500; color: var(--fg-3); }
.vf-cap__note { font-size: 12px; line-height: 20px; color: var(--fg-3); }
.vf-bar { display: flex; height: 10px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
.vf-bar div { background: var(--brand); }
.vf-used { display: flex; justify-content: space-between; font-size: 12px; line-height: 18px; color: var(--fg-2); }
.vf-used b { color: var(--fg); }

.vf-level { gap: 8px; padding: 14px 16px; }
.vf-level__title { font-size: 15px; line-height: 24px; font-weight: 800; }
.vf-level__needs { font-size: 13px; line-height: 22px; color: var(--fg-2); }
.vf-level__limits { font-size: 12px; line-height: 20px; color: var(--fg-3); }

.vf-up { gap: 14px; padding: 16px; }
.vf-up__head { display: flex; flex-direction: column; gap: 6px; }
.vf-photo { display: flex; flex-direction: column; gap: 6px; }
.vf-photo__label { font-size: 13px; line-height: 20px; font-weight: 700; }
.vf-photo__btn {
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
.vf-photo__cta { font-weight: 700; color: var(--brand-fg); }
.vf-photo__hint { font-size: 12px; color: var(--fg-3); }
.vf-note { font-size: 12px; line-height: 20px; color: var(--fg-3); }
.vf-note--center { text-align: center; }

@media (min-width: 768px) {
  .vf-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .vf-sec--levels .vf-grid { gap: 16px; }
  .vf-grid--start { align-items: start; }
}
@media (min-width: 1200px) {
  .vf-sec { gap: 20px; }
  .vf-cap { padding: 18px 20px; }
  .vf-cap--cart { gap: 12px; }
  .vf-cap__icon { width: 40px; height: 40px; }
  .vf-cap__text b { font-size: 15px; line-height: 24px; }
  .vf-cap__amount { font-size: 16px; }
  .vf-level { padding: 16px 20px; }
  .vf-level__title { font-size: 16px; line-height: 26px; }
  .vf-up { padding: 20px; }
  .vf-up__head { flex-direction: row; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
}
</style>
