<script setup lang="ts">
// Staff second step (TOTP, 6 digits) after the OTP login: enrollment on the first login, a challenge on every login.
// DESIGN REVIEW NEEDED (open item): this screen is not in the design handoff. It is a stopgap built only from
// DS components and tokens, with no new visual language; replace it once the design team draws it.
// The QR code is not drawn (no QR library yet): the otpauth link and the secret are shown as text to copy.
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { MfaEnrollStartResponse } from '@bixyshop/shared'
import { Button, Notice, OtpInput, TextField } from '@/ds'
import { api, errorMessage, setCsrfToken } from '@/lib/api'
import { loadSession, logout, me, safeNext } from '@/lib/session'
import { useShell } from '@/lib/shell'

useShell({ tab: false, footer: 'none' })

const route = useRoute()
const router = useRouter()
const enrolled = computed(() => !!me.value?.mfaEnrolled)
const setup = ref<MfaEnrollStartResponse | null>(null)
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
    error.value = errorMessage(e)
    code.value = ''
  } finally {
    busy.value = false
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
        <p class="mfa__lead">این کلید را در برنامه احراز هویت اضافه کنید، بعد کد ۶ رقمی آن را وارد کنید. کلید فقط همین یک بار نمایش داده می‌شود.</p>
        <TextField label="کلید" :value="setup.secretBase32" dir="ltr" read-only />
        <TextField label="پیوند otpauth" :value="setup.otpauthUrl" dir="ltr" read-only multiline :rows="3" />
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
</style>
