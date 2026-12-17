<script setup lang="ts">
// s5-admin-modules. BIXY-07: GET/PUT /api/admin/settings/modules (referral and loyalty stay off without rules; the
// emergency sale / checkout pause), plus the launch gate and the vendor onboarding matrix (super admin).
import { reactive, ref, watchEffect } from 'vue'
import { Button, Icon, KeyValueList, Notice, Select, StatusChip, Switch, TextField } from '@/ds'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { copied, notConnected, toast } from '@/lib/toast'
import { errorMessage } from '@/lib/api'
import { faWhen } from '@/lib/orders'
import { launchGateGet, modulesGet, modulesPut, vendorApprove, vendorCreate, vendorPatch, type GateItem, type Switches, type Vendor } from '@/lib/ops'

type Sample = typeof import('@/fixtures/screens/s5-admin-modules').default
type Fx = Sample & { api?: { switches: Switches; gate: { open: boolean; items: GateItem[] }; vendors: Vendor[] } }
const UNDEFINED = [{ label: 'قواعد', value: 'تعریف نشده' }]
async function load(): Promise<Fx> {
  const [{ switches }, lg] = await Promise.all([modulesGet(), launchGateGet()])
  return {
    future: [
      { icon: 'users', name: 'رفرال (معرفی دوستان)', desc: 'مشتری با کد معرف، دوستانش را دعوت می‌کند.', on: switches.referral, rules: UNDEFINED, note: 'تا مدیریت پاداش و شرط‌ها را تعریف نکند، خاموش می‌ماند.' },
      { icon: 'gift', name: 'سطح وفاداری', desc: 'سطح مشتری با خریدهای بیشتر بالا می‌رود.', on: switches.loyalty, rules: UNDEFINED, note: 'تا مدیریت امتیاز و سطح‌ها را تعریف نکند، خاموش می‌ماند.' },
    ],
    // Built and always on in this version; switching them off is not part of the MVP (D-07-3).
    active: [
      { icon: 'chat', name: 'چت آنلاین', desc: 'بدون سرویس تأییدشده، فرم تیکت جای آن را می‌گیرد', on: true },
      { icon: 'ticket', name: 'تیکت پشتیبانی', desc: 'همیشه روشن', on: true },
      { icon: 'sms', name: 'پیامک وضعیت سفارش', desc: 'سرویس آزمایشی؛ پیامک واقعی فرستاده نمی‌شود', on: true },
    ],
    api: { switches, gate: lg.gate, vendors: lg.vendors },
  } as unknown as Fx
}
const { data: fx, state: screen, retry } = useScreen<Fx>('s5-admin-modules', { load })

// Local on/off state per module name, seeded from the loaded data.
const on = reactive<Record<string, boolean>>({})
watchEffect(() => {
  if (fx.value) for (const m of [...fx.value.future, ...fx.value.active]) on[m.name] ??= m.on
})

// C8: a module whose rules are not defined yet cannot be switched on (the server keeps it off too).
const rulesDefined = (rules: { value: string }[]) => rules.every((r) => r.value !== 'تعریف نشده')

const saving = ref(false)
const pause = reactive({ salePaused: false, checkoutPaused: false, reason: '' })
watchEffect(() => {
  const s = fx.value?.api?.switches
  if (s) Object.assign(pause, { salePaused: s.salePaused, checkoutPaused: s.checkoutPaused })
})
async function save() {
  if (!fx.value?.api) return notConnected('ModulesPage:save')
  if (pause.reason.trim().length < 3) return toast('دلیل تغییر را بنویسید (در تاریخچه ثبت می‌شود).', 'warn')
  saving.value = true
  try {
    await modulesPut({ salePaused: pause.salePaused, checkoutPaused: pause.checkoutPaused, reason: pause.reason.trim() })
    pause.reason = ''
    toast('تغییرات ذخیره شد')
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    saving.value = false
  }
}

// Vendor onboarding matrix: propose, record contract / evidence / Iran test, a second person approves.
const KIND_FA: Record<string, string> = { payment: 'درگاه پرداخت', sms: 'پیامک', kyc: 'احراز هویت', chat: 'چت آنلاین', hosting: 'میزبانی', supplier: 'تأمین‌کننده', email: 'ایمیل' }
// Same keys as VENDOR_KINDS (shared ops.ts); not imported, so this page does not pull zod into its chunk.
const kindOptions = Object.entries(KIND_FA).map(([value, label]) => ({ value, label }))
const STATUS_FA: Record<string, string> = { candidate: 'نامزد', evaluating: 'در حال ارزیابی', approved: 'تأییدشده', rejected: 'ردشده' }
const nv = reactive({ kind: 'payment', name: '' })
const ev = reactive<Record<string, { contractRef: string; evidenceRef: string; tested: string }>>({})
const evOf = (v: Vendor) => (ev[v.id] ??= { contractRef: v.contractRef ?? '', evidenceRef: v.evidenceRef ?? '', tested: v.iranE2eTestedAt?.slice(0, 10) ?? '' })
async function act(fn: () => Promise<unknown>, done: string) {
  try {
    await fn()
    toast(done)
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  }
}
const GATE_FA: Record<string, string> = {
  'vendor:payment': 'قرارداد و آزمون درگاه پرداخت',
  'vendor:sms': 'قرارداد و آزمون سرویس پیامک',
  'vendor:kyc': 'قرارداد و آزمون سرویس احراز هویت',
  'vendor:hosting': 'میزبانی تأییدشده',
  'vendor:supplier': 'تأمین‌کننده و مجوز ناشر',
  'adapter:payment': 'اتصال واقعی درگاه پرداخت',
  'adapter:sms': 'اتصال واقعی پیامک و کپچا پیش از ارسال کد',
  'adapter:kyc': 'اتصال واقعی احراز هویت',
  legal: 'متن‌های حقوقی تأییدشده',
  'restore-drill': 'آزمون بازیابی پشتیبان در محیط واقعی',
  config: 'تنظیمات محیط تولید',
}
const addVendor = () => act(() => vendorCreate({ kind: nv.kind, name: nv.name.trim(), status: 'evaluating' }).then(() => (nv.name = '')), 'سرویس به فهرست اضافه شد')
const saveEvidence = (v: Vendor) => {
  const e = evOf(v)
  return act(() => vendorPatch(v.id, { contractRef: e.contractRef.trim() || null, evidenceRef: e.evidenceRef.trim() || null, iranE2eTestedAt: e.tested ? new Date(`${e.tested}T12:00:00+03:30`).toISOString() : null }), 'مدارک ثبت شد؛ همکار دیگری باید تأیید کند')
}
</script>

<template>
  <main v-if="fx" class="adm-page">
    <div class="mod-head">
      <div class="mod-head__text">
        <h1>ماژول‌ها</h1>
        <p v-if="isDesktop">هر ماژول را روشن یا خاموش کنید. ماژولی که قواعدش هنوز تعریف نشده، خاموش می‌ماند و به مشتری چیزی نشان نمی‌دهد.</p>
        <p v-else>ماژولی که قواعدش تعریف نشده، خاموش می‌ماند.</p>
      </div>
      <Button v-if="isDesktop" variant="primary" size="sm" icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
    </div>

    <div class="mod-grid">
      <section v-for="f in fx.future" :key="f.name" class="mod-card">
        <div class="mod-card__top">
          <span class="mod-card__icon"><Icon :name="f.icon" :size="isDesktop ? 22 : 18" /></span>
          <div class="mod-card__text">
            <b>{{ f.name }}</b>
            <span>{{ f.desc }}</span>
          </div>
          <Switch
            v-model:checked="on[f.name]"
            :aria-label="`روشن بودن ${f.name}`"
            :disabled="!rulesDefined(f.rules)"
            :aria-describedby="rulesDefined(f.rules) ? undefined : `mod-reason-${f.icon}`"
          />
        </div>
        <div class="mod-card__chips">
          <StatusChip v-if="on[f.name]" tone="ok" size="sm" icon="check-circle">روشن</StatusChip>
          <StatusChip v-else tone="neutral" size="sm" icon="x-circle">خاموش</StatusChip>
          <StatusChip v-if="!rulesDefined(f.rules)" tone="warn" size="sm" icon="clock">قواعد تعریف نشده</StatusChip>
        </div>
        <span v-if="!rulesDefined(f.rules)" :id="`mod-reason-${f.icon}`" class="mod-card__reason">قواعد این بخش هنوز تعریف نشده است.</span>
        <KeyValueList @copy="copied" v-if="isDesktop" :items="f.rules" />
        <span class="mod-card__note">{{ f.note }}</span>
      </section>
    </div>

    <section class="mod-active">
      <h2>ماژول‌های فعال</h2>
      <div v-for="a in fx.active" :key="a.name" class="mod-row">
        <span v-if="isDesktop" class="mod-row__icon"><Icon :name="a.icon" :size="18" /></span>
        <span class="mod-row__text">
          <b>{{ a.name }}</b>
          <small>{{ a.desc }}</small>
        </span>
        <Switch v-model:checked="on[a.name]" :aria-label="`روشن بودن ${a.name}`" :disabled="!!fx.api" />
      </div>
    </section>

    <!-- BIXY-07, real API only (no board yet): DESIGN REVIEW NEEDED -->
    <template v-if="fx.api">
      <section class="mod-active" aria-labelledby="mod-pause-h">
        <h2 id="mod-pause-h">توقف اضطراری</h2>
        <div class="mod-row">
          <span class="mod-row__text">
            <b>توقف فروش</b>
            <small>همه‌ی بسته‌ها غیرقابل خرید می‌شوند؛ پیش‌فاکتور، سفارش و پرداخت تازه پذیرفته نمی‌شود. سفارش‌های پرداخت‌شده انجام می‌شوند.</small>
          </span>
          <Switch v-model:checked="pause.salePaused" aria-label="توقف فروش" />
        </div>
        <div class="mod-row">
          <span class="mod-row__text">
            <b>توقف ثبت سفارش و پرداخت</b>
            <small>فروشگاه دیده می‌شود ولی سفارش تازه و شروع پرداخت پذیرفته نمی‌شود.</small>
          </span>
          <Switch v-model:checked="pause.checkoutPaused" aria-label="توقف ثبت سفارش و پرداخت" />
        </div>
        <TextField v-model:value="pause.reason" label="دلیل تغییر" help="با نام شما در تاریخچه ثبت می‌شود." />
        <small v-if="fx.api.switches.updatedAt" class="mod-card__note">آخرین تغییر: {{ faWhen(fx.api.switches.updatedAt) }}</small>
      </section>

      <section class="mod-active" aria-labelledby="mod-gate-h">
        <h2 id="mod-gate-h">دروازه‌ی راه‌اندازی فروش واقعی</h2>
        <StatusChip :tone="fx.api.gate.open ? 'ok' : 'err'" size="sm" :icon="fx.api.gate.open ? 'check-circle' : 'lock'">{{ fx.api.gate.open ? 'باز' : 'بسته' }}</StatusChip>
        <span class="mod-card__note">فروش واقعی فقط وقتی باز می‌شود که همه‌ی موارد زیر تأیید شده باشند. سرویس‌های آزمایشی هیچ‌وقت جای سرویس واقعی را نمی‌گیرند.</span>
        <div v-for="g in fx.api.gate.items" :key="g.id" class="mod-row">
          <span class="mod-row__text">
            <b>{{ GATE_FA[g.id] ?? g.id }}</b>
            <small dir="ltr" class="mod-ltr">{{ g.detail }}</small>
          </span>
          <StatusChip :tone="g.status === 'PASS' ? 'ok' : 'warn'" size="sm">{{ g.status === 'PASS' ? 'تأیید' : g.status === 'FAIL' ? 'رد' : 'مسدود' }}</StatusChip>
        </div>
      </section>

      <section class="mod-active" aria-labelledby="mod-vendors-h">
        <h2 id="mod-vendors-h">سرویس‌دهنده‌ها و قراردادها</h2>
        <span class="mod-card__note">برای هر سرویس، شماره‌ی قرارداد، مدرک و تاریخ آزمون کامل در ایران را ثبت کنید؛ همکار دیگری با دسترسی تنظیمات تأیید می‌کند. هر ویرایش، تأیید را برمی‌دارد.</span>
        <div v-for="v in fx.api.vendors" :key="v.id" class="mod-vendor">
          <div class="mod-row__text">
            <b><bdi dir="auto">{{ v.name }}</bdi>، {{ KIND_FA[v.kind] ?? v.kind }}</b>
            <small>{{ STATUS_FA[v.status] ?? v.status }}</small>
          </div>
          <div class="mod-vendor__fields">
            <TextField v-model:value="evOf(v).contractRef" label="شماره‌ی قرارداد" dir="ltr" />
            <TextField v-model:value="evOf(v).evidenceRef" label="مدرک (پیوند یا شماره‌ی سند)" dir="ltr" />
            <TextField v-model:value="evOf(v).tested" label="تاریخ آزمون در ایران (میلادی)" dir="ltr" placeholder="2026-12-17" />
          </div>
          <div class="mod-vendor__actions">
            <Button variant="secondary" size="sm" icon="check" @click="saveEvidence(v)">ثبت مدارک</Button>
            <Button v-if="v.status !== 'approved'" variant="ghost" size="sm" icon="shield" @click="act(() => vendorApprove(v.id), 'سرویس تأیید شد')">تأیید نفر دوم</Button>
          </div>
        </div>
        <div class="mod-vendor__fields">
          <Select v-model:value="nv.kind" label="نوع سرویس" :options="kindOptions" />
          <TextField v-model:value="nv.name" label="نام سرویس" />
          <Button variant="secondary" size="sm" icon="plus" :disabled="nv.name.trim().length < 2" @click="addVendor">افزودن</Button>
        </div>
      </section>
    </template>

    <Notice v-if="isDesktop" tone="info" title="سطح وفاداری با سطح احراز یکی نیست">سطح احراز برای سقف خرید است و سطح وفاداری برای پاداش. کیف پول هم جداست و هیچ‌کدام آن را تغییر نمی‌دهند.</Notice>
    <template v-else>
      <Notice tone="info" title="وفاداری با احراز یکی نیست">سطح احراز برای سقف خرید است و سطح وفاداری برای پاداش.</Notice>
      <Button variant="primary" size="lg" block icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
    </template>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.mod-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.mod-head__text {
  display: flex;
  flex-direction: column;
}
.mod-head h1 {
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
.mod-head p {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}

.mod-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.mod-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.mod-card__top {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.mod-card__icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--surface-2);
  color: var(--fg-2);
  flex: none;
}
.mod-card__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.mod-card__text b {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.mod-card__text span {
  font-size: 12px;
  line-height: 19px;
  color: var(--fg-2);
}
.mod-card__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.mod-card__note {
  font-size: 11.5px;
  line-height: 18px;
  color: var(--fg-3);
}

.mod-active {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.mod-active h2 {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
  margin-bottom: 4px;
}
.mod-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.mod-row__icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: var(--brand-soft);
  color: var(--brand-fg);
  flex: none;
}
.mod-row__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.mod-row__text b {
  font-size: 13.5px;
  font-weight: 800;
}
.mod-row__text small {
  font-size: 11.5px;
  color: var(--fg-3);
}

@media (min-width: 1200px) {
  .mod-head__text {
    gap: 2px;
  }
  .mod-head h1 {
    font-size: 24px;
    line-height: 36px;
  }
  .mod-head p {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }
  .mod-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .mod-card {
    gap: 12px;
    padding: 18px;
    border-radius: 20px;
  }
  .mod-card__top {
    gap: 12px;
  }
  .mod-card__icon {
    width: 44px;
    height: 44px;
    border-radius: 14px;
  }
  .mod-card__text b {
    font-size: 16px;
    line-height: 26px;
  }
  .mod-card__text span {
    font-size: 12.5px;
    line-height: 20px;
  }
  .mod-active {
    gap: 4px;
    padding: 16px;
    border-radius: 20px;
  }
  .mod-active h2 {
    font-size: 16px;
    line-height: 26px;
  }
  .mod-row {
    gap: 12px;
  }
  .mod-row__text b {
    font-size: 14px;
  }
  .mod-row__text small {
    font-size: 12px;
  }
}
.mod-card__reason { font-size: 12.5px; line-height: 20px; color: var(--fg-2); }
.mod-ltr { text-align: left; unicode-bidi: plaintext; }
.mod-vendor { display: flex; flex-direction: column; gap: 8px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.mod-vendor__fields { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; align-items: end; }
.mod-vendor__actions { display: flex; gap: 8px; flex-wrap: wrap; }
@media (min-width: 1200px) {
  .mod-vendor__fields { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
