<script setup lang="ts">
// s4-account-profile (C06). Real data: display name (editable) and phone (read-only, never changeable) from
// the session, saved with PATCH /api/account/profile. Email, saved game IDs and notification switches have no
// API yet, so they only appear with `?fixture=design` (the board's sample data for design QA).
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FormDialog from '@/components/FormDialog.vue'
import type { SessionUser } from '@bixyshop/shared'
import PageState from '@/components/PageState.vue'
import { Button, ConfirmDialog, Icon, IconButton, Notice, SegmentedControl, Select, Switch, TextField } from '@/ds'
import type { SegmentedOption } from '@/ds/SegmentedControl.vue'
import { useScreenData } from '@/fixtures'
import { api, errorMessage } from '@/lib/api'
import { designSession, displayPhone, logout, me } from '@/lib/session'
import { useShell } from '@/lib/shell'
import { setTheme, storedThemeChoice, type ThemeChoice } from '@/lib/theme'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const fx = useScreenData<typeof import('@/fixtures/screens/s4-account-profile').default>('s4-account-profile')
/** Board sample data, only under `?fixture=design`. */
const sample = computed(() => (designSession ? fx.value : null))
const router = useRouter()

useShell(() => ({ tab: 4, user: sample.value?.user ?? null, cartCount: sample.value?.cartCount ?? null }))

const themes: SegmentedOption[] = [
  { value: 'light', label: 'روشن' },
  { value: 'dark', label: 'تیره' },
  { value: 'system', label: 'مثل دستگاه' },
]
const phoneHelp = 'ورود با همین شماره و کد یک‌بارمصرف است.'

const displayName = ref('')
const email = ref('')
const ticketSms = ref(false)
const offers = ref(false)
const themeChoice = ref<string>(storedThemeChoice())
const saving = ref(false)
const message = ref<{ tone: 'ok' | 'err'; text: string } | null>(null)

// The watcher must not clear `message`: a successful save replaces `me`, which would wipe «تغییرات ذخیره شد».
function syncFields() {
  if (sample.value) {
    email.value = sample.value.email
    ticketSms.value = sample.value.ticketSms
    offers.value = sample.value.offers
    themeChoice.value = sample.value.theme
  } else displayName.value = me.value?.displayName ?? ''
}
function reset() {
  message.value = null
  syncFields()
}
watch([sample, me], syncFields, { immediate: true })

// The theme is a device preference: it applies at once, the rest waits for «ذخیره تغییرات».
function onTheme(value: string) {
  setTheme(value as ThemeChoice)
}

async function save() {
  if (designSession) return
  saving.value = true
  message.value = null
  try {
    const r = await api<{ user: SessionUser }>('/api/account/profile', { method: 'PATCH', body: { displayName: displayName.value.trim() } })
    me.value = r.user
    message.value = { tone: 'ok', text: 'تغییرات ذخیره شد.' }
  } catch (e) {
    message.value = { tone: 'err', text: errorMessage(e) }
  } finally {
    saving.value = false
  }
}
// F-UI-05 saved game IDs (BIXY-02 wires them). Review: ?fixture=design&open=add-id | remove-id
type GameId = NonNullable<typeof sample.value>['ids'][number]
const route = useRoute()
const idForm = ref<{ mode: 'add' | 'edit'; game: string; id: string; error?: string } | null>(null)
const removing = ref<GameId | null>(null)
function addId() {
  idForm.value = { mode: 'add', game: sample.value?.idGames[0] ?? '', id: '' }
}
function editId(g: GameId) {
  idForm.value = { mode: 'edit', game: g.game, id: g.id }
}
function saveId() {
  const f = idForm.value
  if (!f) return
  // Player IDs are Latin letters and digits; the game's own rule is checked on the server.
  f.error = /^[A-Za-z0-9_-]{4,32}$/.test(f.id.trim()) ? undefined : 'آی‌دی را با حروف لاتین یا عدد وارد کنید.'
  if (f.error) return
  // API: POST /account/game-ids, PATCH /account/game-ids/:id (docs/stage-notes/BIXY-02.md)
  idForm.value = null
  notConnected(f.mode === 'add' ? 'ProfilePage:addId' : 'ProfilePage:editId')
}
function removeId() {
  // API: DELETE /account/game-ids/:id
  removing.value = null
  notConnected('ProfilePage:removeId')
}
if (sample.value && route.query.open === 'add-id') addId()
if (sample.value && route.query.open === 'remove-id') removing.value = sample.value.ids[0] ?? null
const askDelete = ref(false)
async function requestDeletion() {
  askDelete.value = false
  try {
    const r = await api<{ ticket: { number: number } }>('/api/account/deletion-request', { method: 'POST' })
    await router.push(`/account/support/${r.ticket.number}`)
  } catch (e) {
    message.value = { tone: 'err', text: errorMessage(e) }
  }
}
async function signOut() {
  if (designSession) return
  await logout()
  await router.replace('/')
}
</script>

<template>
  <main v-if="sample || me" class="acct-page">
    <div class="head">
      <component :is="isDesktop ? 'h1' : 'h2'" class="title" :class="{ 'bx-sr': !isDesktop }">اطلاعات حساب</component>
      <div v-if="isDesktop" class="head__actions">
        <Button variant="ghost" size="md" :disabled="saving" @click="reset">انصراف</Button>
        <Button variant="primary" size="md" icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
      </div>
    </div>

    <div class="cols">
      <section class="card card--personal" aria-labelledby="pf-personal">
        <component :is="isDesktop ? 'h2' : 'h3'" id="pf-personal" class="card__title">اطلاعات شخصی</component>
        <TextField v-if="sample" label="نام و نام خانوادگی" :value="sample.name" read-only :locked-reason="sample.nameLocked" />
        <TextField
          v-else
          v-model:value="displayName"
          label="نام و نام خانوادگی"
          :input-props="{ name: 'name', autocomplete: 'name', maxlength: 60 }"
        />
        <TextField label="شماره موبایل" :value="sample?.phone ?? displayPhone(me?.phone ?? '')" dir="ltr" read-only locked-reason="شماره‌ی موبایل قابل تغییر نیست." :help="sample?.phoneHelp ?? phoneHelp" />
        <TextField
          v-if="sample"
          v-model:value="email"
          label="ایمیل (اختیاری)"
          :placeholder="sample.emailPlaceholder"
          dir="ltr"
          :help="sample.emailHelp"
          :input-props="{ type: 'email', name: 'email', autocomplete: 'email', inputmode: 'email' }"
        />
      </section>

      <section v-if="sample" class="card card--ids" aria-labelledby="pf-ids">
        <div class="card__head">
          <component :is="isDesktop ? 'h2' : 'h3'" id="pf-ids" class="card__title">شناسه‌های بازی ذخیره‌شده</component>
          <Button variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="plus" @click="addId">افزودن</Button>
        </div>
        <p class="note">{{ sample.idsNote }}</p>
        <ul class="ids">
          <li v-for="g in sample.ids" :key="g.id" class="gid">
            <span class="gid__icon"><Icon :name="g.icon" :size="18" /></span>
            <div class="gid__text">
              <b class="gid__game"><bdi>{{ g.game }}</bdi></b>
              <span class="gid__id">{{ g.label }}، <bdi class="bx-id">{{ g.id }}</bdi></span>
            </div>
            <IconButton icon="edit" :label="`ویرایش آی‌دی ${g.game}`" variant="ghost" :size="isDesktop ? 'sm' : 'md'" @click="editId(g)" />
            <IconButton icon="trash" :label="`حذف آی‌دی ${g.game}`" variant="ghost" :size="isDesktop ? 'sm' : 'md'" @click="removing = g" />
          </li>
        </ul>
      </section>

      <section class="card card--prefs" aria-labelledby="pf-prefs">
        <component :is="isDesktop ? 'h2' : 'h3'" id="pf-prefs" class="card__title">اعلان‌ها و نمایش</component>
        <template v-if="sample">
          <Switch label="پیامک وضعیت سفارش" :description="sample.orderSmsNote" :checked="sample.orderSms" disabled />
          <Switch v-model:checked="ticketSms" label="پیامک پاسخ تیکت" description="با خاموش کردن پیامک، وضعیت در پنل همچنان نمایش داده می‌شود." />
          <Switch v-model:checked="offers" label="پیشنهادها و تخفیف‌ها" :description="sample.offersNote" />
        </template>
        <SegmentedControl v-model:value="themeChoice" label="پوسته" :options="sample?.themes ?? themes" @change="onTheme" />
      </section>

      <!-- BIXY-07 privacy workflows (real account only; no board yet): DESIGN REVIEW NEEDED -->
      <section v-if="!sample" class="card" aria-labelledby="pf-data">
        <component :is="isDesktop ? 'h2' : 'h3'" id="pf-data" class="card__title">داده‌های من</component>
        <p class="note">نسخه‌ای از اطلاعات حساب، سفارش‌ها، تیکت‌ها و کیف پول خود را دریافت کنید. کد ملی کامل و کدهای تحویل‌شده در آن نیست. حذف داده‌ها درخواستی است که همکار پشتیبانی بررسی می‌کند؛ سوابقی که قانون یا حساب‌های مالی نگه‌داشتنشان را لازم می‌داند، پس از بررسی حقوقی نگه داشته می‌شوند. <RouterLink to="/legal/privacy">حریم خصوصی (پیش‌نویس)</RouterLink></p>
        <Button variant="secondary" icon="upload" href="/api/account/data-export" download>دریافت داده‌های من</Button>
        <Button variant="ghost" icon="trash" @click="askDelete = true">درخواست حذف داده‌ها</Button>
      </section>
    </div>
    <ConfirmDialog v-if="askDelete" title="درخواست حذف داده‌ها؟" confirm-label="ثبت درخواست" danger @confirm="requestDeletion" @cancel="askDelete = false">
      یک تیکت برای پشتیبانی ثبت می‌شود و نتیجه را در «پشتیبانی» می‌بینید.
    </ConfirmDialog>

    <Notice v-if="message" :tone="message.tone" role="status">{{ message.text }}</Notice>

    <div v-if="!isDesktop" class="actions">
      <Button variant="primary" size="lg" block icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
      <Button variant="ghost" block icon="logout" @click="signOut">خروج از حساب</Button>
    </div>
  </main>
  <!-- the session is still loading (the router guard needs one for /account) -->
  <PageState v-else state="loading" />
  <template v-if="sample">
    <!-- DESIGN REVIEW NEEDED: F-UI-05 -->
    <FormDialog v-if="idForm" :title="idForm.mode === 'add' ? 'افزودن آی‌دی' : 'ویرایش آی‌دی'" submit-label="ذخیره آی‌دی" :width="440" @submit="saveId" @close="idForm = null">
      <Select v-model:value="idForm.game" label="بازی" :options="[...sample.idGames]" />
      <TextField v-model:value="idForm.id" label="آی‌دی بازیکن" dir="ltr" required :error="idForm.error" :input-props="{ autocomplete: 'off', spellcheck: 'false' }" help="همان عددی که در پروفایل بازی می‌بینید." />
    </FormDialog>
    <ConfirmDialog v-if="removing" :title="`حذف آی‌دی ${removing.game}؟`" confirm-label="حذف" danger @confirm="removeId" @cancel="removing = null">
      آی‌دی <bdi class="bx-id">{{ removing.id }}</bdi> از فهرست شما حذف می‌شود. سفارش‌های قبلی تغییری نمی‌کنند.
    </ConfirmDialog>
  </template>
</template>

<style scoped>
.head {
  display: contents;
}
.title {
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.head__actions {
  display: flex;
  gap: 10px;
}
.cols {
  display: contents;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: var(--space-4);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.card--ids {
  gap: 12px;
}
.card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.card__title {
  font-size: 18px;
  line-height: 28px;
  font-weight: 800;
}
.note {
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.ids {
  display: contents;
  list-style: none;
}
.gid {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--surface-2);
  border-radius: 14px;
}
.gid__icon {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: var(--brand-soft);
  color: var(--brand-fg);
  display: grid;
  place-items: center;
  flex: none;
}
.gid__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.gid__game {
  font-size: 14px;
  line-height: 22px;
  font-weight: 700;
}
.gid__id {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}
.actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

@media (min-width: 1200px) {
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .cols {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
    align-items: start;
  }
  .card {
    padding: 20px;
  }
  .card--personal,
  .card--prefs {
    grid-column: 1;
  }
  .card--ids {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
}
</style>
