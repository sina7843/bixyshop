<script setup lang="ts">
import BxPicture from '@/ds/_Picture.vue'
// Login (P04): phone step (/login) and one-time-code step (/login?step=otp). OTP only, no password.
// Real flow against /api/auth/otp/*. With `?fixture=design` (design QA) the board's sample values are
// shown and the buttons only show their loading state, exactly as the board.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ERROR_MESSAGES_FA, normalizeIranMobile, type OtpRequestResponse, type OtpVerifyResponse } from '@bixyshop/shared'
import { Button, Icon, IconButton, Notice, OtpInput, TextField } from '@/ds'
import { useScreenData } from '@/fixtures'
import { ApiError, api, errorMessage } from '@/lib/api'
import { asset } from '@/lib/assets'
import { faDigits } from '@/lib/format'
import { designSession, displayPhone, safeNext, setSession } from '@/lib/session'
import { useShell } from '@/lib/shell'
import { theme } from '@/lib/theme'
import { isDesktop } from '@/lib/viewport'

type Phone = typeof import('@/fixtures/screens/s3-login-phone').default
type Otp = typeof import('@/fixtures/screens/s3-login-otp').default

const route = useRoute()
const router = useRouter()
const isOtp = computed(() => route.query.step === 'otp')
const fx = useScreenData<Phone & Partial<Otp>>(() => (isOtp.value ? 's3-login-otp' : 's3-login-phone'))
/** Board sample data, only under `?fixture=design`. */
const sample = computed(() => (designSession ? fx.value : null))

// Mobile boards draw their own header (back + logo) and no TabBar; desktop uses SiteHeader.
useShell(() => ({ header: isDesktop.value, tab: false, footer: 'none', cartCount: sample.value?.cartCount ?? null }))

const logo = computed(() => asset(theme.value === 'dark' ? 'Logos/bixy-fa-horizontal-on-dark.svg' : 'Logos/bixy-fa-horizontal.svg'))
const art = asset('States/login-otp.png')
const devHint = import.meta.env.DEV && !designSession

const phone = ref('')
const code = ref('')
const loading = ref(false)
const error = ref('')
/** The phone example of the INVALID_PHONE copy: Latin digits, shown in <bdi dir="ltr"> (F-12). */
const PHONE_EXAMPLE = '09121234567'
const challenge = ref<(OtpRequestResponse & { phone: string }) | null>(null)
watch(
  sample,
  (v) => {
    if (!designSession) return
    phone.value = v?.phone ?? ''
    code.value = v?.code ?? ''
    loading.value = false
  },
  { immediate: true },
)

// Persian, Arabic or Latin digits; 09…, +98…, 0098… or 9…, spaces allowed. The server validates again.
const phoneE164 = computed(() => normalizeIranMobile(phone.value))
const phoneValid = computed(() => phoneE164.value !== null)
const codeLength = computed(() => sample.value?.codeLength ?? challenge.value?.length ?? 6)
const shownPhone = computed(() => sample.value?.phone ?? (challenge.value ? displayPhone(challenge.value.phone) : ''))

// Resend countdown, from a deadline so a throttled background tab still shows the right time.
const left = ref(0)
let deadline = 0
let tick: ReturnType<typeof setInterval> | undefined
function startTimer(seconds: number) {
  deadline = Date.now() + seconds * 1000
  clearInterval(tick)
  const update = () => {
    left.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
    if (!left.value) clearInterval(tick)
  }
  update()
  tick = setInterval(update, 1000)
}
onBeforeUnmount(() => clearInterval(tick))
const pad = (n: number) => String(n).padStart(2, '0')
const resendIn = computed(() => sample.value?.resendIn ?? `${pad(Math.floor(left.value / 60))}:${pad(left.value % 60)}`)

// Real flow: the code step needs a challenge from this visit (a reload starts over at the phone step).
watch(
  isOtp,
  (otp) => {
    error.value = ''
    if (!designSession && otp && !challenge.value) router.replace({ name: 'login', query: { ...route.query, step: undefined } })
  },
  { immediate: true },
)

async function requestCode() {
  error.value = ''
  if (!phoneE164.value) {
    if (!designSession) error.value = ERROR_MESSAGES_FA.INVALID_PHONE
    return
  }
  loading.value = true
  if (designSession) return
  try {
    const r = await api<OtpRequestResponse>('/api/auth/otp/request', { method: 'POST', body: { phone: phoneE164.value } })
    challenge.value = { ...r, phone: phoneE164.value }
    code.value = ''
    startTimer(r.resendIn)
    if (!isOtp.value) await router.push({ name: 'login', query: { ...route.query, step: 'otp' } })
  } catch (e) {
    error.value = errorMessage(e)
    if (e instanceof ApiError && e.retryAfter && isOtp.value) startTimer(e.retryAfter)
  } finally {
    loading.value = false
  }
}

async function verifyCode() {
  if (code.value.length < codeLength.value) return
  if (designSession) return void (loading.value = true)
  if (!challenge.value) return
  error.value = ''
  loading.value = true
  try {
    const r = await api<OtpVerifyResponse>('/api/auth/otp/verify', {
      method: 'POST',
      body: { challengeId: challenge.value.challengeId, phone: challenge.value.phone, code: code.value },
    })
    setSession(r.user, r.csrfToken)
    const next = route.query.next
    if (r.mfaRequired) await router.replace({ name: 'staff-mfa', query: typeof next === 'string' ? { next } : {} })
    else await router.replace(safeNext(next, r.user.isStaff ? '/admin' : '/account'))
  } catch (e) {
    error.value = errorMessage(e)
    code.value = ''
    // An expired or used challenge is dead: offer a new code at once.
    if (e instanceof ApiError && (e.errorCode === 'OTP_EXPIRED' || e.errorCode === 'OTP_USED')) startTimer(0)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <header v-if="!isDesktop" class="lg-top">
    <IconButton icon="chevron-right" label="بازگشت" variant="ghost" :to="isOtp ? { name: 'login', query: { next: route.query.next } } : '/'" />
    <img class="lg-top__logo" :src="logo" alt="بیکسی‌شاپ" />
    <div class="lg-top__gap"></div>
  </header>

  <main v-if="!isDesktop" class="lg">
    <BxPicture class="lg__art" :src="art" alt="" eager />
    <div class="lg__head">
      <h1 class="lg__title">{{ isOtp ? 'کد تأیید را وارد کنید' : 'ورود به بیکسی‌شاپ' }}</h1>
      <template v-if="isOtp">
        <p class="lg__lead">
          کد {{ faDigits(codeLength) }} رقمی به <bdi class="bx-id lg__phone">{{ shownPhone }}</bdi> فرستاده شد.
        </p>
        <RouterLink class="lg__change" :to="{ name: 'login', query: { next: route.query.next } }">تغییر شماره</RouterLink>
      </template>
      <p v-else class="lg__lead">شماره موبایلتان را وارد کنید تا کد تأیید برایتان پیامک شود. حساب جدید هم با همین مرحله ساخته می‌شود.</p>
    </div>

    <template v-if="isOtp">
      <div class="lg__otp"><OtpInput v-model:value="code" :length="codeLength" :disabled="loading" /></div>
      <div v-if="sample || left > 0" class="lg__timer">
        <Icon name="clock" :size="16" />
        <span>ارسال دوباره کد تا <bdi class="bx-id">{{ resendIn }}</bdi></span>
      </div>
      <div v-else class="lg__timer">
        <Button variant="ghost" size="sm" :loading="loading" @click="requestCode">ارسال دوباره کد</Button>
      </div>
      <Notice v-if="error" tone="err" role="alert">{{ error }}</Notice>
      <Notice v-if="devHint" tone="info">محیط توسعه: پیامک واقعی فرستاده نمی‌شود. کد را از صندوق پیامک آزمایشی (<bdi dir="ltr">/api/dev/sms-inbox</bdi>) بردارید.</Notice>
    </template>
    <TextField
      v-else
      v-model:value="phone"
      label="شماره موبایل"
      dir="ltr"
      :success="phoneValid"
      :error="error || undefined"
      :input-props="{ type: 'tel', inputmode: 'numeric', autocomplete: 'tel', name: 'phone' }"
    >
      <template #error><template v-for="(part, i) in error.split(PHONE_EXAMPLE)" :key="i"><bdi v-if="i" dir="ltr">{{ PHONE_EXAMPLE }}</bdi>{{ part }}</template></template>
    </TextField>

    <Notice v-if="sample?.hasCart" tone="info">سبد شما ({{ faDigits(sample.cartRows) }} ردیف) حفظ می‌شود.</Notice>
    <div class="lg__grow"></div>

    <Button v-if="isOtp" variant="primary" size="lg" block icon-end="arrow-left" :loading="loading" @click="verifyCode">ورود</Button>
    <Button v-else variant="primary" size="lg" block icon-end="arrow-left" :loading="loading" @click="requestCode">دریافت کد تأیید</Button>

    <p v-if="isOtp" class="lg__legal">این شماره، شماره ثابت حساب شما می‌شود و بعداً قابل تغییر نیست.</p>
    <p v-else class="lg__legal">
      ورود فقط با شماره موبایل و کد یک‌بارمصرف است. با ورود، <RouterLink class="lg__link" to="/legal/terms">قوانین بیکسی‌شاپ</RouterLink> را می‌پذیرید.
    </p>
  </main>

  <main v-else class="lgd">
    <section class="lgd__card">
      <div class="lgd__form">
        <div class="lgd__head">
          <h1 class="lgd__title">{{ isOtp ? 'کد تأیید را وارد کنید' : 'ورود به بیکسی‌شاپ' }}</h1>
          <p v-if="isOtp" class="lg__lead">
            کد {{ faDigits(codeLength) }} رقمی به <bdi class="bx-id lg__phone">{{ shownPhone }}</bdi> فرستاده شد.
            <RouterLink class="lg__link" :to="{ name: 'login', query: { next: route.query.next } }">تغییر شماره</RouterLink>
          </p>
          <p v-else class="lg__lead">شماره موبایلتان را وارد کنید تا کد تأیید برایتان پیامک شود. حساب جدید هم با همین مرحله ساخته می‌شود.</p>
        </div>

        <template v-if="isOtp">
          <OtpInput v-model:value="code" :length="codeLength" :disabled="loading" />
          <div v-if="sample || left > 0" class="lg__timer lgd__timer">
            <Icon name="clock" :size="16" />
            <span>ارسال دوباره کد تا <bdi class="bx-id">{{ resendIn }}</bdi></span>
          </div>
          <div v-else class="lg__timer lgd__timer">
            <Button variant="ghost" size="sm" :loading="loading" @click="requestCode">ارسال دوباره کد</Button>
          </div>
          <Notice v-if="error" tone="err" role="alert">{{ error }}</Notice>
          <Notice v-if="devHint" tone="info">محیط توسعه: پیامک واقعی فرستاده نمی‌شود. کد را از صندوق پیامک آزمایشی (<bdi dir="ltr">/api/dev/sms-inbox</bdi>) بردارید.</Notice>
          <Button variant="primary" size="lg" block icon-end="arrow-left" :loading="loading" @click="verifyCode">ورود</Button>
          <p class="lgd__legal">ورود فقط با شماره موبایل و کد یک‌بارمصرف است. این شماره، شماره ثابت حساب شما می‌شود و بعداً قابل تغییر نیست.</p>
        </template>
        <template v-else>
          <TextField
            v-model:value="phone"
            label="شماره موبایل"
            dir="ltr"
            :success="phoneValid"
            :error="error || undefined"
            :input-props="{ type: 'tel', inputmode: 'numeric', autocomplete: 'tel', name: 'phone' }"
          >
            <template #error><template v-for="(part, i) in error.split(PHONE_EXAMPLE)" :key="i"><bdi v-if="i" dir="ltr">{{ PHONE_EXAMPLE }}</bdi>{{ part }}</template></template>
          </TextField>
          <Button variant="primary" size="lg" block icon-end="arrow-left" :loading="loading" @click="requestCode">دریافت کد تأیید</Button>
          <p class="lgd__legal">
            ورود فقط با شماره موبایل و کد یک‌بارمصرف است. با ورود، <RouterLink class="lg__link" to="/legal/terms">قوانین بیکسی‌شاپ</RouterLink> را می‌پذیرید.
          </p>
        </template>
      </div>
      <div class="lgd__side">
        <BxPicture class="lgd__art" :src="art" alt="" eager />
        <Notice v-if="sample?.hasCart" tone="info">سبد شما ({{ faDigits(sample.cartRows) }} ردیف) حفظ می‌شود.</Notice>
      </div>
    </section>
  </main>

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
