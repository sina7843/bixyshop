<script setup lang="ts">
// s5-admin-staff (A15): colleagues and the permissions of each role.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Button, Checkbox, ConfirmDialog, IconButton, Select, StatusChip, TextField } from '@/ds'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import { fixturesOn, useScreen } from '@/fixtures'
import { faDigits } from '@/lib/format'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

type Fx = typeof import('@/fixtures/screens/s5-admin-staff').default
const { data: fx, state: screen, retry } = useScreen<Fx>('s5-admin-staff')

// local, editable copies of the fixture
const staff = ref<Fx['staff']>([])
const perms = ref<Fx['perms']>([])
const mobileRole = ref('')
const saving = ref(false)

watch(
  fx,
  (f) => {
    if (!f) return
    staff.value = f.staff.map((s) => ({ ...s }))
    perms.value = f.perms.map((p) => ({ ...p, on: [...p.on] }))
    mobileRole.value = f.mobileRole
  },
  { immediate: true },
)

const roleLabel = (v: string) => fx.value?.roleOptions.find((r) => r.value === v)?.label ?? ''
const mobileCol = computed(() => fx.value?.roleOptions.findIndex((r) => r.value === mobileRole.value) ?? -1)
const mobileLocked = computed(() => mobileRole.value === fx.value?.lockedRole)

// F-UI-01 forms (BIXY-07 wires them). Review: ?fixture=design&open=invite | actions | role
type Staff = Fx['staff'][number]
const route = useRoute()
const open = ref<'invite' | 'role' | 'actions' | 'changeRole' | 'deactivate' | 'resetMfa' | null>(null)
const target = ref<Staff | null>(null)
const form = ref({ phone: '', name: '', role: '', title: '', perms: [] as boolean[] })

const roleCol = (role: string) => fx.value?.roleOptions.findIndex((r) => r.value === role) ?? -1
function blankForm(role = '') {
  const col = roleCol(role)
  form.value = { phone: '', name: '', role, title: '', perms: perms.value.map((p) => (col >= 0 ? !!p.on[col] : false)) }
}
// The invite's permission list starts from the picked role's column.
watch(
  () => form.value.role,
  (role) => {
    const col = roleCol(role)
    if (open.value === 'invite' && col >= 0) form.value.perms = perms.value.map((p) => !!p.on[col])
  },
)
function invite() {
  blankForm(fx.value?.mobileRole ?? '')
  open.value = 'invite'
}
function staffActions(s: Staff) {
  target.value = s
  open.value = 'actions'
}
function addRole() {
  blankForm()
  open.value = 'role'
}
async function pick(next: 'changeRole' | 'deactivate' | 'resetMfa') {
  open.value = null
  await nextTick()
  if (next === 'changeRole') form.value.role = target.value?.role ?? ''
  open.value = next
}
function submit(id: string) {
  // API: POST /admin/staff/invitations, POST /admin/roles, PATCH /admin/staff/:id (docs/stage-notes/BIXY-07.md).
  // «بازنشانی ورود دومرحله‌ای» is CLI-only today (F-17 admin:reset-mfa).
  open.value = null
  notConnected(id)
}
if (fixturesOn && route.query.open) {
  let done = false
  watch(
    fx,
    (f) => {
      if (!f || done) return
      done = true
      if (route.query.open === 'invite') invite()
      else if (route.query.open === 'role') addRole()
      else if (route.query.open === 'actions' && staff.value[1]) staffActions(staff.value[1])
    },
    { immediate: true },
  )
}
function changeRole() {
  // API: PATCH /admin/staff/:id { role }
  notConnected('StaffPage:changeRole')
}
function changePerm() {
  // API: PATCH /admin/roles/:role/permissions (desktop saves per cell)
  notConnected('StaffPage:changePerm')
}
function save() {
  // API: PUT /admin/roles/:role/permissions
  notConnected('StaffPage:save')
}
</script>

<template>
  <main v-if="fx" class="adm-page stf">
    <div class="stf__head">
      <div class="stf__titles">
        <h1 class="stf__h1">همکاران و دسترسی</h1>
        <p v-if="isDesktop" class="stf__lead">همکاران با موبایل، کد پیامکی و کد برنامه‌ی احراز هویت وارد می‌شوند. هر اقدام با نام همکار در تاریخچه ثبت می‌شود.</p>
      </div>
      <Button variant="primary" :size="isDesktop ? 'sm' : 'md'" icon="plus" @click="invite">{{ isDesktop ? 'دعوت همکار' : 'دعوت' }}</Button>
    </div>

    <template v-if="!isDesktop">
      <span class="stf__note">همکاران با موبایل، کد پیامکی و کد برنامه‌ی احراز هویت وارد می‌شوند. هر اقدام با نام همکار ثبت می‌شود.</span>

      <div v-for="s in staff" :key="s.phone" class="stf__row">
        <span class="stf__avatar" aria-hidden="true">{{ s.initial }}</span>
        <span class="stf__who">
          <b class="stf__name">{{ s.name }}</b>
          <small class="stf__meta">{{ roleLabel(s.role) }}، {{ s.today }}</small>
        </span>
        <StatusChip :tone="s.tone as 'ok'" size="sm">{{ s.state }}</StatusChip>
        <IconButton icon="dots" :label="`اقدام‌های همکار، ${s.name}`" variant="ghost" @click="staffActions(s)" />
      </div>

      <section class="stf__card stf__card--m">
        <h2 class="stf__h2">دسترسی هر نقش</h2>
        <Select v-model:value="mobileRole" label="نقش" :options="fx.roleOptions" @change="saving = false" />
        <template v-if="mobileCol >= 0">
          <Checkbox
            v-for="p in perms"
            :key="p.label"
            v-model:checked="p.on[mobileCol]"
            :label="p.label"
            :disabled="mobileLocked"
            @change="saving = false"
          />
        </template>
        <Button variant="secondary" block icon="check" :loading="saving" :disabled="mobileLocked" @click="save">ذخیره دسترسی‌ها</Button>
      </section>
    </template>

    <template v-else>
      <section class="stf__card">
        <h2 class="stf__h2">همکاران ({{ faDigits(staff.length) }})</h2>
        <div class="stf__scroll" tabindex="0" role="region" aria-label="جدول همکاران، با اسکرول افقی">
          <table class="stf__table">
            <thead>
              <tr>
                <th scope="col">همکار</th>
                <th scope="col">نقش</th>
                <th scope="col">وضعیت</th>
                <th scope="col">امروز</th>
                <th scope="col"><span class="bx-sr">اقدام</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in staff" :key="s.phone">
                <td>
                  <div class="stf__cell">
                    <span class="stf__avatar stf__avatar--sm" aria-hidden="true">{{ s.initial }}</span>
                    <span>
                      <b class="stf__name">{{ s.name }}</b>
                      <div><bdi class="bx-id stf__phone">{{ s.phone }}</bdi></div>
                    </span>
                  </div>
                </td>
                <td class="stf__role">
                  <Select v-model:value="s.role" size="sm" :options="fx.roleOptions" :aria-label="`نقش ${s.name}`" @change="changeRole" />
                </td>
                <td><StatusChip :tone="s.tone as 'ok'" size="sm">{{ s.state }}</StatusChip></td>
                <td class="stf__today">{{ s.today }}</td>
                <td class="stf__act">
                  <IconButton icon="dots" :label="`اقدام‌های همکار، ${s.name}`" variant="ghost" size="sm" @click="staffActions(s)" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="stf__card">
        <div class="stf__cardhead">
          <h2 class="stf__h2">دسترسی هر نقش</h2>
          <Button variant="ghost" size="sm" icon="plus" @click="addRole">نقش جدید</Button>
        </div>
        <div class="stf__scroll" tabindex="0" role="region" aria-label="جدول دسترسی نقش‌ها، با اسکرول افقی">
          <table class="stf__table">
            <thead>
              <tr>
                <th scope="col">دسترسی</th>
                <th v-for="r in fx.roleOptions" :key="r.value" scope="col" class="stf__center">{{ r.label }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in perms" :key="p.label">
                <td class="stf__perm">{{ p.label }}</td>
                <td v-for="(r, i) in fx.roleOptions" :key="r.value" class="stf__permcell">
                  <div class="stf__check">
                    <Checkbox
                      v-model:checked="p.on[i]"
                      label=""
                      :aria-label="`${p.label}، نقش ${r.label}`"
                      :disabled="r.value === fx.lockedRole"
                      @change="changePerm"
                    />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <span class="stf__foot">دسترسی‌های نقش «مدیر» قفل است. بخش‌های بدون دسترسی در منوی همکار با قفل دیده می‌شوند.</span>
      </section>
    </template>
  </main>

  <template v-if="fx">
    <!-- DESIGN REVIEW NEEDED: F-UI-01 (a) invite -->
    <FormDialog v-if="open === 'invite'" title="دعوت همکار" submit-label="فرستادن دعوت" @submit="submit('StaffPage:فرستادن دعوت')" @close="open = null">
      <TextField v-model:value="form.phone" label="شماره موبایل" dir="ltr" required placeholder="09121234567" :input-props="{ type: 'tel', inputmode: 'numeric', autocomplete: 'off' }" />
      <TextField v-model:value="form.name" label="نام" required />
      <Select v-model:value="form.role" label="نقش" :options="fx.roleOptions" />
      <fieldset class="stf__perms">
        <legend class="stf__legend">دسترسی‌ها</legend>
        <Checkbox v-for="(p, i) in perms" :key="p.label" v-model:checked="form.perms[i]" :label="p.label" :disabled="form.role === fx.lockedRole" />
      </fieldset>
    </FormDialog>
    <!-- DESIGN REVIEW NEEDED: F-UI-01 (c) new role -->
    <FormDialog v-else-if="open === 'role'" title="نقش جدید" submit-label="ساخت نقش" @submit="submit('StaffPage:ساخت نقش')" @close="open = null">
      <TextField v-model:value="form.title" label="نام نقش" required />
      <fieldset class="stf__perms">
        <legend class="stf__legend">دسترسی‌ها</legend>
        <Checkbox v-for="(p, i) in perms" :key="p.label" v-model:checked="form.perms[i]" :label="p.label" />
      </fieldset>
    </FormDialog>
    <!-- DESIGN REVIEW NEEDED: F-UI-01 (b) staff actions -->
    <FormDialog v-else-if="open === 'actions' && target" :title="`اقدام‌های همکار، ${target.name}`" :width="400" @close="open = null">
      <div class="stf__menu">
        <Button variant="ghost" block icon="user" @click="pick('changeRole')">تغییر نقش</Button>
        <Button variant="ghost" block icon="lock" @click="pick('resetMfa')">بازنشانی ورود دومرحله‌ای</Button>
        <Button variant="ghost" block icon="x-circle" @click="pick('deactivate')">غیرفعال کردن</Button>
      </div>
    </FormDialog>
    <FormDialog v-else-if="open === 'changeRole' && target" :title="`تغییر نقش ${target.name}`" submit-label="ذخیره نقش" :width="420" @submit="submit('StaffPage:changeRole')" @close="open = null">
      <Select v-model:value="form.role" label="نقش" :options="fx.roleOptions" />
    </FormDialog>
    <ConfirmDialog v-else-if="open === 'deactivate' && target" :title="`غیرفعال کردن ${target.name}؟`" confirm-label="غیرفعال کردن" danger @confirm="submit('StaffPage:غیرفعال کردن')" @cancel="open = null">
      {{ target.name }} دیگر نمی‌تواند وارد پنل شود و نشست‌های باز او بسته می‌شود.
    </ConfirmDialog>
    <ConfirmDialog v-else-if="open === 'resetMfa' && target" title="بازنشانی ورود دومرحله‌ای؟" confirm-label="بازنشانی" danger @confirm="submit('StaffPage:بازنشانی ورود دومرحله‌ای')" @cancel="open = null">
      کد برنامه‌ی احراز هویت {{ target.name }} پاک می‌شود و برای ورود بعدی باید آن را دوباره فعال کند.
    </ConfirmDialog>
  </template>
  <PageState v-else :state="screen" @retry="retry">
    <template #action><Button variant="secondary" icon="plus" @click="invite">دعوت همکار</Button></template>
  </PageState>
</template>

<style scoped>
.stf__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.stf__titles {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.stf__h1 {
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
.stf__lead {
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.stf__note {
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.stf__row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
}
.stf__avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: var(--brand-soft);
  color: var(--brand-fg);
  display: grid;
  place-items: center;
  font-weight: 900;
  flex: none;
}
.stf__avatar--sm {
  width: 34px;
  height: 34px;
}
.stf__who {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.stf__name {
  font-weight: 800;
}
.stf__who .stf__name {
  font-size: 14px;
}
.stf__meta {
  font-size: 11.5px;
  color: var(--fg-3);
}
.stf__card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.stf__card--m {
  padding: 14px;
  border-radius: 18px;
}
.stf__cardhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.stf__h2 {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.stf__scroll {
  overflow-x: auto;
}
.stf__table {
  width: 100%;
  min-width: 760px;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
  line-height: 20px;
}
.stf__table th {
  text-align: start;
  padding: 8px 12px;
  background: var(--surface-2);
  color: var(--fg-2);
  font-size: 12px;
  font-weight: 800;
}
.stf__table th.stf__center {
  text-align: center;
}
.stf__table th:first-child {
  border-start-start-radius: 10px;
  border-end-start-radius: 10px;
}
.stf__table th:last-child {
  border-start-end-radius: 10px;
  border-end-end-radius: 10px;
}
.stf__table td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
}
.stf__table td.stf__perm,
.stf__table td.stf__permcell {
  padding: 8px 12px;
}
.stf__perm {
  font-weight: 700;
}
.stf__cell {
  display: flex;
  align-items: center;
  gap: 10px;
}
.stf__phone {
  font-size: 12px;
  color: var(--fg-3);
}
.stf__role {
  min-width: 190px;
}
.stf__today {
  color: var(--fg-2);
}
.stf__act {
  text-align: end;
}
.stf__check {
  display: flex;
  justify-content: center;
}
.stf__perms {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  border: 0;
}
.stf__legend {
  margin-block-end: 6px;
  font-size: 13px;
  line-height: 20px;
  font-weight: 700;
}
.stf__menu {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.stf__menu :deep(.bx-btn) {
  justify-content: flex-start;
}
.stf__foot {
  font-size: 11.5px;
  color: var(--fg-3);
}

@media (min-width: 1200px) {
  .stf__head {
    align-items: flex-end;
    gap: 16px;
    flex-wrap: wrap;
  }
  .stf__h1 {
    font-size: 24px;
    line-height: 36px;
  }
  .stf__h2 {
    font-size: 16px;
    line-height: 26px;
  }
}
</style>
