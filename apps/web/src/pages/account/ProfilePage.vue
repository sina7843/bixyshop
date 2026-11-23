<script setup lang="ts">
import { ref, watch } from 'vue'
import ScreenPending from '@/components/ScreenPending.vue'
import { Button, Icon, IconButton, SegmentedControl, Switch, TextField } from '@/ds'
import { useScreenData } from '@/fixtures'
import { useShell } from '@/lib/shell'
import { setTheme } from '@/lib/theme'
import { isDesktop } from '@/lib/viewport'

const fx = useScreenData<typeof import('@/fixtures/screens/s4-account-profile').default>('s4-account-profile')

useShell(() => ({ tab: 4, user: fx.value?.user ?? null, cartCount: fx.value?.cartCount ?? null }))

const email = ref('')
const ticketSms = ref(false)
const offers = ref(false)
const themeChoice = ref('system')
const saving = ref(false)

function reset() {
  if (!fx.value) return
  email.value = fx.value.email
  ticketSms.value = fx.value.ticketSms
  offers.value = fx.value.offers
  themeChoice.value = fx.value.theme
}
watch(fx, reset, { immediate: true })

// The theme is a device preference: it applies at once, the rest waits for «ذخیره تغییرات».
function onTheme(value: string) {
  setTheme(value === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : value === 'dark' ? 'dark' : 'light')
}

function save() {
  // API: PATCH /account/profile { email, ticketSms, offers } (phone and verified name are read-only, C06)
  saving.value = true
}
function addId() {
  // API: POST /account/game-ids (form not designed yet: see openQuestions)
}
function editId(_id: string) {
  // API: PATCH /account/game-ids/:id
}
function removeId(_id: string) {
  // API: DELETE /account/game-ids/:id
}
function signOut() {
  // API: POST /auth/logout
}
</script>

<template>
  <main v-if="fx" class="acct-page">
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
        <TextField label="نام و نام خانوادگی" :value="fx.name" read-only :locked-reason="fx.nameLocked" />
        <TextField label="شماره موبایل" :value="fx.phone" dir="ltr" read-only :help="fx.phoneHelp" />
        <TextField
          v-model:value="email"
          label="ایمیل (اختیاری)"
          :placeholder="fx.emailPlaceholder"
          dir="ltr"
          :help="fx.emailHelp"
          :input-props="{ type: 'email', name: 'email', autocomplete: 'email', inputmode: 'email' }"
        />
      </section>

      <section class="card card--ids" aria-labelledby="pf-ids">
        <div class="card__head">
          <component :is="isDesktop ? 'h2' : 'h3'" id="pf-ids" class="card__title">شناسه‌های بازی ذخیره‌شده</component>
          <Button variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="plus" @click="addId">افزودن</Button>
        </div>
        <p class="note">{{ fx.idsNote }}</p>
        <ul class="ids">
          <li v-for="g in fx.ids" :key="g.id" class="gid">
            <span class="gid__icon"><Icon :name="g.icon" :size="18" /></span>
            <div class="gid__text">
              <b class="gid__game"><bdi>{{ g.game }}</bdi></b>
              <span class="gid__id">{{ g.label }}، <bdi class="bx-id">{{ g.id }}</bdi></span>
            </div>
            <IconButton icon="edit" label="ویرایش" variant="ghost" :size="isDesktop ? 'sm' : 'md'" @click="editId(g.id)" />
            <IconButton icon="trash" label="حذف" variant="ghost" :size="isDesktop ? 'sm' : 'md'" @click="removeId(g.id)" />
          </li>
        </ul>
      </section>

      <section class="card card--prefs" aria-labelledby="pf-prefs">
        <component :is="isDesktop ? 'h2' : 'h3'" id="pf-prefs" class="card__title">اعلان‌ها و نمایش</component>
        <Switch label="پیامک وضعیت سفارش" :description="fx.orderSmsNote" :checked="fx.orderSms" disabled />
        <Switch v-model:checked="ticketSms" label="پیامک پاسخ تیکت" />
        <Switch v-model:checked="offers" label="پیشنهادها و تخفیف‌ها" :description="fx.offersNote" />
        <SegmentedControl v-model:value="themeChoice" label="پوسته" :options="fx.themes" @change="onTheme" />
      </section>
    </div>

    <div v-if="!isDesktop" class="actions">
      <Button variant="primary" size="lg" block icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
      <Button variant="ghost" block icon="logout" @click="signOut">خروج از حساب</Button>
    </div>
  </main>
  <ScreenPending v-else />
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
