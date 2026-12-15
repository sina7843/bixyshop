<script setup lang="ts">
// Staff second step (TOTP, 6 digits) after the OTP login: enrollment on the first login, a challenge on every login.
// DESIGN REVIEW NEEDED (open item, S-07): this screen is not in the design handoff. It is built only from
// DS components and tokens, with no new visual language; replace it once the design team draws it.
// S-07: the otpauth URI becomes an inline SVG QR code in the browser (uqr, no network: the secret never leaves the page).
import { computed, ref } from 'vue'
import { renderSVG } from 'uqr'
import { useRoute, useRouter } from 'vue-router'
import type { MfaEnrollStartResponse } from '@bixyshop/shared'
import { Button, Notice, OtpInput, TextField } from '@/ds'
import { ApiError, api, errorMessage, setCsrfToken } from '@/lib/api'
import { faDigits } from '@/lib/format'
import { toast } from '@/lib/toast'
import { loadSession, logout, me, safeNext } from '@/lib/session'
import { useScreenData } from '@/fixtures'
import { useShell } from '@/lib/shell'

useShell({ tab: false, footer: 'none' })

const route = useRoute()
const router = useRouter()
const enrolled = computed(() => !!me.value?.mfaEnrolled)
// Design review: `?fixture=design&step=setup` shows the QR step with a sample key (dev and staging only).
const sample = useScreenData<{ setup: MfaEnrollStartResponse }>('staff-mfa')
const setup = ref<MfaEnrollStartResponse | null>(route.query.step === 'setup' ? (sample.value?.setup ?? null) : null)
const code = ref('')
/** One-time code from the operator (provisioning CLI); first enrollment needs it (F-02). */
const enrollmentCode = ref('')
const busy = ref(false)
const error = ref('')

async function run(task: () => Promise<void>) {
  error.value = ''
  busy.value = true
  try {
    await task()
  } catch (e) {
    error.value = mfaError(e)
    code.value = ''
  } finally {
    busy.value = false
  }
}

// S-07 copy: a wrong code and the lockout (minutes from retryAfter).
function mfaError(e: unknown): string {
  if (e instanceof ApiError && e.errorCode === 'MFA_INVALID') return 'کد درست نیست. کد تازه‌ی برنامه را وارد کنید.'
  if (e instanceof ApiError && e.errorCode === 'RATE_LIMITED' && e.retryAfter)
    return `چند بار کد اشتباه وارد شد. ${faDigits(Math.ceil(e.retryAfter / 60))} دقیقه‌ی دیگر دوباره امتحان کنید.`
  return errorMessage(e)
}

// Modules drawn in currentColor on a transparent ground; the box colours come from tokens (see .mfa__qr).
const qrSvg = computed(() => (setup.value ? renderSVG(setup.value.otpauthUrl, { border: 0, whiteColor: 'transparent', blackColor: 'currentColor' }) : ''))

async function copyKey() {
  if (!setup.value) return
  try {
    await navigator.clipboard.writeText(setup.value.secretBase32)
    toast('کلید کپی شد')
  } catch {
    toast('کپی نشد. کلید را از کادر انتخاب کنید.', 'err')
  }
}

const startEnroll = () => run(async () => {
  setup.value = await api<MfaEnrollStartResponse>('/api/auth/mfa/enroll/start', { method: 'POST', body: { enrollmentCode: enrollmentCode.value } })
  enrollmentCode.value = ''
})

// After enrolling, the session may already count as verified; otherwise the next code is asked for
// (the same 30-second code cannot be used twice).
const submit = () => run(async () => {
  if (code.value.length < 6) return
  // The server rotates to a new MFA-verified session (F-16): take its CSRF token at once, then reload /me.
  const r = await api<{ csrfToken: string }>(enrolled.value ? '/api/auth/mfa/verify' : '/api/auth/mfa/enroll/confirm', { method: 'POST', body: { code: code.value } })
  setCsrfToken(r.csrfToken)
  code.value = ''
  setup.value = null
  const user = await loadSession(true)
  if (user?.mfaVerified) await router.replace(safeNext(route.query.next, '/admin'))
})

async function signOut() {
  await logout()
  await router.replace('/')
}
</script>

<template>
  <main class="mfa">
    <section class="mfa__card" aria-labelledby="mfa-title">
      <h1 id="mfa-title" class="mfa__title">ورود دومرحله‌ای همکاران</h1>

      <template v-if="enrolled">
        <p class="mfa__lead">کد ۶ رقمی برنامه احراز هویت (مثل <bdi dir="ltr">Google Authenticator</bdi>) را وارد کنید.</p>
        <OtpInput v-model:value="code" :length="6" :error="!!error" :disabled="busy" label="کد ورود دومرحله‌ای" />
      </template>
      <template v-else-if="setup">
        <ol class="mfa__steps">
          <li>برنامه‌ی احراز هویت (مثل <bdi dir="ltr">Google Authenticator</bdi>) را باز کنید.</li>
          <li>کد QR را اسکن کنید یا کلید را وارد کنید.</li>
          <li>کد ۶ رقمی برنامه را وارد کنید.</li>
        </ol>
        <!-- eslint-disable-next-line vue/no-v-html -- SVG paths generated locally by uqr; no user text inside. -->
        <div class="mfa__qr" role="img" aria-label="کد QR ورود دومرحله‌ای" v-html="qrSvg" />
        <TextField label="کلید" :value="setup.secretBase32" dir="ltr" read-only help="کلید فقط همین یک بار نمایش داده می‌شود." />
        <Button variant="secondary" icon="copy" @click="copyKey">کپی کلید</Button>
        <OtpInput v-model:value="code" :length="6" :error="!!error" :disabled="busy" label="کد ورود دومرحله‌ای" />
      </template>
      <template v-else>
        <p class="mfa__lead">برای ورود به پنل همکاران، ورود دومرحله‌ای را با یک برنامه احراز هویت فعال کنید.</p>
        <TextField
          v-model:value="enrollmentCode"
          label="کد فعال‌سازی"
          help="این کد را مدیر هنگام ساخت حساب به شما داده است."
          dir="ltr"
          required
          :input-props="{ autocomplete: 'one-time-code', autocapitalize: 'characters', spellcheck: 'false', maxlength: 32 }"
        />
      </template>

      <Notice v-if="error" tone="err" role="alert">{{ error }}</Notice>

      <Button v-if="enrolled || setup" variant="primary" size="lg" block :loading="busy" @click="submit">تأیید کد</Button>
      <Button v-else variant="primary" size="lg" block :loading="busy" :disabled="!enrollmentCode.trim()" disabled-reason="کد فعال‌سازی را وارد کنید." @click="startEnroll">فعال‌سازی ورود دومرحله‌ای</Button>
      <Button variant="ghost" block icon="logout" @click="signOut">خروج</Button>
    </section>
  </main>
</template>

<style scoped>
.mfa { flex-grow: 9999; display: flex; justify-content: center; padding: var(--space-6) var(--space-4); }
.mfa__card { width: 100%; max-width: 440px; display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-6); background: var(--surface); border: 1px solid var(--line); border-radius: 24px; box-sizing: border-box; }
.mfa__title { margin: 0; font-size: 22px; line-height: 34px; font-weight: 900; }
.mfa__lead { margin: 0; font-size: 14px; line-height: 24px; color: var(--fg-2); }
.mfa__steps { margin: 0; list-style: persian; padding-inline-start: var(--space-5); display: flex; flex-direction: column; gap: var(--space-1); font-size: 14px; line-height: 24px; color: var(--fg-2); }
/* High contrast in both themes (tokens only): dark modules on a light ground, with a quiet zone. */
.mfa__qr { align-self: center; width: 200px; padding: var(--space-4); border-radius: var(--radius-md); background: var(--surface); color: var(--fg); border: 1px solid var(--line); }
html[data-theme='dark'] .mfa__qr { background: var(--fg); color: var(--on-brand); }
.mfa__qr :deep(svg) { display: block; width: 100%; height: auto; }
</style>
