<script setup lang="ts">
// Login (P04): phone step (/login) and one-time-code step (/login?step=otp). OTP only, no password.
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import ScreenPending from '@/components/ScreenPending.vue'
import { Button, Icon, IconButton, Notice, OtpInput, TextField } from '@/ds'
import { useScreenData } from '@/fixtures'
import { asset } from '@/lib/assets'
import { faDigits } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { theme } from '@/lib/theme'
import { isDesktop } from '@/lib/viewport'

type Phone = typeof import('@/fixtures/screens/s3-login-phone').default
type Otp = typeof import('@/fixtures/screens/s3-login-otp').default

const route = useRoute()
const isOtp = computed(() => route.query.step === 'otp')
const fx = useScreenData<Phone & Partial<Otp>>(() => (isOtp.value ? 's3-login-otp' : 's3-login-phone'))

// Mobile boards draw their own header (back + logo) and no TabBar; desktop uses SiteHeader.
useShell(() => ({ header: isDesktop.value, tab: false, footer: 'none', cartCount: fx.value?.cartCount ?? null }))

const logo = computed(() => asset(theme.value === 'dark' ? 'Logos/bixy-fa-horizontal-on-dark.svg' : 'Logos/bixy-fa-horizontal.svg'))
const art = asset('States/login-otp.png')

const phone = ref('')
const code = ref('')
const loading = ref(false)
watch(
  fx,
  (v) => {
    phone.value = v?.phone ?? ''
    code.value = v?.code ?? ''
    loading.value = false
  },
  { immediate: true },
)

// Iranian mobile number: 09 + 9 digits (spaces allowed while typing). The server validates again.
const phoneValid = computed(() => /^09\d{9}$/.test(phone.value.replace(/\s/g, '')))
const codeLength = computed(() => fx.value?.codeLength ?? 5)

function requestCode() {
  if (!phoneValid.value) return
  // API: POST /auth/otp/request { phone } -> then go to { name: 'login', query: { step: 'otp' } }
  loading.value = true
}

function verifyCode() {
  if (code.value.length < codeLength.value) return
  // API: POST /auth/otp/verify { phone, code } -> session; guest cart is kept and merged by the server
  loading.value = true
}
</script>

<template>
  <header v-if="fx && !isDesktop" class="lg-top">
    <IconButton icon="chevron-right" label="بازگشت" variant="ghost" :to="isOtp ? { name: 'login' } : '/'" />
    <img class="lg-top__logo" :src="logo" alt="بیکسی‌شاپ" />
    <div class="lg-top__gap"></div>
  </header>

  <main v-if="fx && !isDesktop" class="lg">
    <img class="lg__art" :src="art" alt="" />
    <div class="lg__head">
      <h1 class="lg__title">{{ isOtp ? 'کد تأیید را وارد کنید' : 'ورود به بیکسی‌شاپ' }}</h1>
      <template v-if="isOtp">
        <p class="lg__lead">
          کد {{ faDigits(codeLength) }} رقمی به <bdi class="bx-id lg__phone">{{ fx.phone }}</bdi> فرستاده شد.
        </p>
        <RouterLink class="lg__change" :to="{ name: 'login' }">تغییر شماره</RouterLink>
      </template>
      <p v-else class="lg__lead">شماره موبایلتان را وارد کنید تا کد تأیید برایتان پیامک شود. حساب جدید هم با همین مرحله ساخته می‌شود.</p>
    </div>

    <template v-if="isOtp">
      <div class="lg__otp"><OtpInput v-model:value="code" :length="codeLength" :disabled="loading" /></div>
      <div class="lg__timer">
        <Icon name="clock" :size="16" />
        <span>ارسال دوباره کد تا <bdi class="bx-id">{{ fx.resendIn }}</bdi></span>
      </div>
    </template>
    <TextField
      v-else
      v-model:value="phone"
      label="شماره موبایل"
      dir="ltr"
      :success="phoneValid"
      :input-props="{ type: 'tel', inputmode: 'numeric', autocomplete: 'tel', name: 'phone' }"
    />

    <Notice v-if="fx.hasCart" tone="info">سبد شما ({{ faDigits(fx.cartRows) }} ردیف) حفظ می‌شود.</Notice>
    <div class="lg__grow"></div>

    <Button v-if="isOtp" variant="primary" size="lg" block icon-end="arrow-left" :loading="loading" @click="verifyCode">ورود</Button>
    <Button v-else variant="primary" size="lg" block icon-end="arrow-left" :loading="loading" @click="requestCode">دریافت کد تأیید</Button>

    <p v-if="isOtp" class="lg__legal">این شماره، شماره ثابت حساب شما می‌شود و بعداً قابل تغییر نیست.</p>
    <p v-else class="lg__legal">
      ورود فقط با شماره موبایل و کد یک‌بارمصرف است. با ورود، <a class="lg__link" href="#">قوانین بیکسی‌شاپ</a> را می‌پذیرید.
    </p>
  </main>

  <main v-else-if="fx" class="lgd">
    <section class="lgd__card">
      <div class="lgd__form">
        <div class="lgd__head">
          <h1 class="lgd__title">{{ isOtp ? 'کد تأیید را وارد کنید' : 'ورود به بیکسی‌شاپ' }}</h1>
          <p v-if="isOtp" class="lg__lead">
            کد {{ faDigits(codeLength) }} رقمی به <bdi class="bx-id lg__phone">{{ fx.phone }}</bdi> فرستاده شد.
            <RouterLink class="lg__link" :to="{ name: 'login' }">تغییر شماره</RouterLink>
          </p>
          <p v-else class="lg__lead">شماره موبایلتان را وارد کنید تا کد تأیید برایتان پیامک شود. حساب جدید هم با همین مرحله ساخته می‌شود.</p>
        </div>

        <template v-if="isOtp">
          <OtpInput v-model:value="code" :length="codeLength" :disabled="loading" />
          <div class="lg__timer lgd__timer">
            <Icon name="clock" :size="16" />
            <span>ارسال دوباره کد تا <bdi class="bx-id">{{ fx.resendIn }}</bdi></span>
          </div>
          <Button variant="primary" size="lg" block icon-end="arrow-left" :loading="loading" @click="verifyCode">ورود</Button>
          <p class="lgd__legal">ورود فقط با شماره موبایل و کد یک‌بارمصرف است. این شماره، شماره ثابت حساب شما می‌شود و بعداً قابل تغییر نیست.</p>
        </template>
        <template v-else>
          <TextField
            v-model:value="phone"
            label="شماره موبایل"
            dir="ltr"
            :success="phoneValid"
            :input-props="{ type: 'tel', inputmode: 'numeric', autocomplete: 'tel', name: 'phone' }"
          />
          <Button variant="primary" size="lg" block icon-end="arrow-left" :loading="loading" @click="requestCode">دریافت کد تأیید</Button>
          <p class="lgd__legal">
            ورود فقط با شماره موبایل و کد یک‌بارمصرف است. با ورود، <a class="lg__link" href="#">قوانین بیکسی‌شاپ</a> را می‌پذیرید.
          </p>
        </template>
      </div>
      <div class="lgd__side">
        <img class="lgd__art" :src="art" alt="" />
        <Notice v-if="fx.hasCart" tone="info">سبد شما ({{ faDigits(fx.cartRows) }} ردیف) حفظ می‌شود.</Notice>
      </div>
    </section>
  </main>

  <ScreenPending v-else />
</template>

<style scoped>
.lg-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 64px;
  padding: 0 12px;
}
.lg-top__logo {
  height: 28px;
}
.lg-top__gap {
  width: 44px;
}

.lg {
  /* the layout spacer (.store__grow) also grows by 1: outweigh it so the page fills the viewport like the board */
  flex-grow: 9999;
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 8px 20px 24px;
}
.lg__art {
  width: 168px;
  height: 168px;
  align-self: center;
  object-fit: contain;
}
.lg__head {
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: center;
}
.lg__title {
  margin: 0;
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.lg__lead {
  margin: 0;
  font-size: 14px;
  line-height: 24px;
  color: var(--fg-2);
}
.lg__phone {
  font-weight: 700;
  color: var(--fg);
}
.lg__change {
  font-size: 13px;
  line-height: 22px;
  font-weight: 700;
  color: var(--brand-fg);
  text-decoration: none;
}
.lg__link {
  font-weight: 700;
  color: var(--brand-fg);
  text-decoration: none;
}
.lg__otp {
  display: flex;
  justify-content: center;
}
.lg__timer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-3);
}
.lg__grow {
  flex-grow: 1;
}
.lg__legal {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
  text-align: center;
}

.lgd {
  flex-grow: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 32px;
}
.lgd__card {
  width: 100%;
  max-width: 920px;
  display: flex;
  flex-wrap: wrap;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 28px;
  overflow: hidden;
  box-shadow: var(--shadow-card);
}
.lgd__form {
  flex: 1 1 380px;
  min-width: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 40px;
}
.lgd__head {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.lgd__title {
  margin: 0;
  font-size: 28px;
  line-height: 42px;
  font-weight: 900;
}
.lgd__timer {
  justify-content: flex-start;
}
.lgd__legal {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.lgd__side {
  flex: 1 1 320px;
  min-width: 0;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 40px;
  background: var(--surface-2);
}
.lgd__art {
  width: 240px;
  height: 240px;
  object-fit: contain;
}
</style>
