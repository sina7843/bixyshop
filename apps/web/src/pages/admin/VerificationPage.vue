<!-- s5-admin-verification (A08): review of verification requests. Mobile = one request + «بعدی در صف»; desktop = queue + detail. -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import { Button, ConfirmDialog, Icon, IconButton, KeyValueList, Notice, Select, StatusChip, Tabs, TextField, VerificationChip } from '@/ds'
import { fixturesOn, useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { copied, notConnected, toast } from '@/lib/toast'
import { errorMessage } from '@/lib/api'
import { formatToman } from '@/lib/format'
import { adminDecide, adminPolicy, adminQueue, adminReasons, adminRequest, irrToToman, levelLabel, resultSourceFa, waitText, type QueueDetail } from '@/lib/kyc'
import { REQUEST_STATUS_FA, RISK_FLAG_FA, type RiskFlagKind } from '@bixyshop/shared'

type Screen = typeof import('@/fixtures/screens/s5-admin-verification').default & { live?: { detail: QueueDetail | null } }

const route = useRoute()
const tab = ref(0)
const TABS = ['open', 'changes', 'done'] as const

// BIXY-04 loader: the queue of the chosen tab (GET /api/admin/verifications), the selected request
// (`?request=`, else the first) and the server's reason list. Needs `verification` on the server.
async function load(): Promise<Screen> {
  const [{ items, counts }, { reasons }, { policy }] = [await adminQueue(TABS[tab.value]!), await adminReasons(), await adminPolicy()]
  const want = typeof route.query.request === 'string' ? route.query.request : null
  const pick = items.find((i) => i.id === want) ?? items[0] ?? null
  const detail = pick ? (await adminRequest(pick.id)).request : null
  const lv = (n: number) => levelLabel(policy.levels, n)
  const queue = items.map((i) => ({ id: i.id, name: i.name ?? 'بدون نام', phone: i.phone, wait: waitText(i.createdAt), level: lv(i.level), reason: i.trigger?.messageFa ?? (i.appealOf ? 'درخواست بازبینی' : 'درخواست مشتری') }))
  const notice = detail?.trigger
    ? `${detail.trigger.messageFa ?? ''}${detail.trigger.cartTotalIrr ? ` جمع سبد: ${formatToman(irrToToman(detail.trigger.cartTotalIrr))} تومان.` : ''} پرداخت تا تصمیم شما انجام نمی‌شود.`
    : detail?.appealOf
      ? `مشتری درخواست بازبینی فرستاده است: ${detail.note ?? ''}`
      : 'مشتری خودش درخواست ارتقای سطح فرستاده است.'
  const title = detail ? `${detail.name ?? 'بدون نام'}، درخواست ${lv(detail.level)}` : 'درخواستی در این بخش نیست'
  const meta = detail ? `${REQUEST_STATUS_FA[detail.status]}، ارسال: ${waitText(detail.createdAt)} پیش` : ''
  return {
    subtitle: 'درخواست‌هایی که پیش از پرداخت احراز می‌خواهند و منتظر تصمیم شما هستند.',
    tabsTop: [{ label: 'منتظر بررسی', count: counts.open }, { label: 'منتظر اصلاح مشتری', count: counts.changes }, { label: 'بررسی‌شده' }],
    selected: detail?.id ?? '',
    queue,
    status: (detail && (detail.status === 'manual_review' || detail.status === 'provider_pending') ? 'pending' : detail?.status === 'changes_requested' ? 'fix' : detail && detail.level >= 3 ? 'l2' : 'l1') as 'pending',
    fieldsKv: detail
      ? [
          { label: 'نام', value: detail.name ?? '—' },
          { label: 'موبایل', value: detail.phone, ltr: true },
          { label: 'کد ملی', value: detail.nationalCode ?? detail.nationalCodeMasked ?? '—', ltr: true },
          { label: 'سطح فعلی', value: lv(detail.currentLevel) },
          { label: 'مجموع خرید حساب', value: `${formatToman(irrToToman(detail.accountTotalIrr) ?? '0')} تومان` },
          { label: 'نتیجه بررسی', value: resultSourceFa(detail) },
          ...detail.openFlags.map((f) => ({ label: 'علامت ریسک', value: RISK_FLAG_FA[f.kind as RiskFlagKind] ?? f.kind })),
        ]
      : [],
    reasons,
    messagePlaceholder: 'مثلاً: شماره موبایل به نام خودتان نیست',
    approveLabel: detail ? `تأیید ${lv(detail.level)}` : 'تأیید',
    mobile: { title, meta, notice, docs: [], next: queue.filter((q) => q.id !== detail?.id) },
    desktop: { title, meta, notice, docs: [] },
    live: { detail },
  } as unknown as Screen
}
const { data: fx, state: screen, retry } = useScreen<Screen>('s5-admin-verification', { load })
const v = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile) : null))
const live = computed(() => fx.value?.live ?? null)
const open = computed(() => !live.value || (!!live.value.detail && (live.value.detail.status === 'manual_review' || live.value.detail.status === 'provider_pending')))
if (!fixturesOn) watch([tab, () => route.query.request], () => void retry())

const reason = ref('')
const message = ref('')
const reasonError = ref('')
const busy = ref<'approve' | 'revise' | 'reject' | null>(null)

async function decide(action: 'approve' | 'request-changes' | 'reject', body: { reasonId?: string; message?: string }, key: 'approve' | 'revise' | 'reject') {
  const id = live.value?.detail?.id
  if (!id) return
  busy.value = key
  try {
    const r = await adminDecide(id, action, body)
    toast(REQUEST_STATUS_FA[r.request.status])
    reason.value = ''
    message.value = ''
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    busy.value = null
  }
}

function approve() {
  // Raises the level (server); the held payment and the SMS are BIXY-05 work.
  if (!live.value) return notConnected('VerificationPage:approve')
  void decide('approve', { message: message.value || undefined }, 'approve')
}
// F-UI-13 (D11): «درخواست اصلاح» opens the reason sheet (reason + «توضیح برای مشتری»), prefilled from the decision card.
// Review: ?fixture=design&open=revise | reject
const reviseOpen = ref(false)
const sheet = ref({ reason: '', message: '', error: '' })
function revise() {
  sheet.value = { reason: reason.value, message: message.value, error: '' }
  reviseOpen.value = true
}
function sendRevise() {
  sheet.value.error = sheet.value.reason ? '' : 'علت اصلاح را انتخاب کنید.'
  if (sheet.value.error) return
  reason.value = sheet.value.reason
  message.value = sheet.value.message
  reviseOpen.value = false
  if (!live.value) return notConnected('VerificationPage:revise')
  void decide('request-changes', { reasonId: sheet.value.reason, message: sheet.value.message || undefined }, 'revise')
}
// D11: rejecting needs a reason too; it runs only after ConfirmDialog (DS-12) and sends that reason.
const rejectAsk = ref(false)
const reasonLabels = computed(() => fx.value?.reasons.map((r) => r.label) ?? [])
function reject(why?: string) {
  rejectAsk.value = false
  if (!why) return
  if (!live.value) return notConnected('VerificationPage:reject')
  const reasonId = fx.value?.reasons.find((r) => r.label === why)?.value
  void decide('reject', { reasonId, message: message.value || undefined }, 'reject')
}
if (fixturesOn && route.query.open) {
  let done = false
  watch(
    fx,
    (f) => {
      if (!f || done) return
      done = true
      if (route.query.open === 'revise') revise()
      else if (route.query.open === 'reject') rejectAsk.value = true
    },
    { immediate: true },
  )
}
</script>

<template>
  <main v-if="fx && v" class="adm-page">
    <!-- Page head -->
    <div v-if="isDesktop" class="vf-head">
      <div class="vf-head__text">
        <h1 class="vf-h1">بررسی احراز</h1>
        <p class="vf-sub">{{ fx.subtitle }}</p>
      </div>
      <Tabs v-model:active="tab" :items="fx.tabsTop" />
    </div>
    <div v-else class="vf-mhead">
      <IconButton icon="chevron-right" label="بازگشت" variant="ghost" to="/admin" />
      <div class="vf-mhead__text">
        <h1 class="vf-h1">{{ v.title }}</h1>
        <span class="vf-mhead__meta">{{ v.meta }}</span>
      </div>
      <VerificationChip :status="fx.status" size="sm" />
    </div>

    <div class="vf-grid">
      <!-- Desktop queue -->
      <section v-if="isDesktop" class="vf-queue" aria-label="صف بررسی احراز">
        <!-- API: the link loads that request (GET /admin/verifications/:id) -->
        <RouterLink
          v-for="q in fx.queue"
          :key="q.id"
          :to="{ query: { request: q.id } }"
          class="vf-q"
          :class="{ 'is-on': q.id === fx.selected }"
          :aria-current="q.id === fx.selected ? 'true' : undefined"
        >
          <div class="vf-q__top">
            <b class="vf-q__name">{{ q.name }}</b>
            <span class="vf-q__wait">{{ q.wait }}</span>
          </div>
          <bdi class="bx-id vf-q__phone">{{ q.phone }}</bdi>
          <div class="vf-q__chips">
            <StatusChip tone="info" size="sm">{{ q.level }}</StatusChip>
            <StatusChip tone="neutral" size="sm">{{ q.reason }}</StatusChip>
          </div>
        </RouterLink>
      </section>

      <component :is="isDesktop ? 'section' : 'div'" class="vf-detail">
        <div v-if="isDesktop" class="vf-dhead">
          <div class="vf-dhead__text">
            <b class="vf-dhead__title">{{ v.title }}</b>
            <span class="vf-dhead__meta">{{ v.meta }}</span>
          </div>
          <VerificationChip v-if="!live || live.detail" :status="fx.status" />
        </div>

        <Notice v-if="!live || live.detail" tone="info" title="چرا احراز لازم شد">{{ v.notice }}</Notice>

        <div v-if="!live || live.detail" class="vf-cols">
          <section class="vf-card">
            <b class="vf-card__title">اطلاعات ارسالی</b>
            <KeyValueList @copy="copied" :items="fx.fieldsKv" />
          </section>
          <section class="vf-card">
            <b class="vf-card__title">مدارک</b>
            <div class="vf-docs">
              <div v-for="d in v.docs" :key="d" class="vf-doc"><Icon name="image" :size="22" />{{ d }}</div>
            </div>
            <span v-if="isDesktop" class="vf-hint">برای بزرگ‌نمایی روی تصویر بزنید. مدارک هر سطح را در «سقف‌ها و سطح احراز» تعیین می‌کنید.</span>
          </section>
        </div>

        <section v-if="!live || live.detail" class="vf-card vf-decide">
          <b class="vf-card__title">تصمیم</b>
          <div class="vf-fields">
            <Select
              v-model:value="reason"
              label="علت اصلاح یا رد"
              :options="fx.reasons"
              placeholder="برای اصلاح یا رد لازم است"
              :error="reasonError || undefined"
              @change="reasonError = ''"
            />
            <TextField v-model:value="message" label="پیام به مشتری (اختیاری)" :placeholder="fx.messagePlaceholder" :multiline="!isDesktop" :rows="3" />
          </div>
          <div class="vf-actions">
            <Button variant="primary" :size="isDesktop ? 'md' : 'lg'" :block="!isDesktop" icon="check" :loading="busy === 'approve'" :disabled="!!busy || !open" :disabled-reason="!open ? 'این درخواست منتظر بررسی نیست' : undefined" @click="approve">
              {{ fx.approveLabel }}
            </Button>
            <div class="vf-actions__rest">
              <Button variant="secondary" icon="edit" :loading="busy === 'revise'" :disabled="!!busy || !open" :disabled-reason="!open ? 'این درخواست منتظر بررسی نیست' : undefined" @click="revise">درخواست اصلاح</Button>
              <Button variant="ghost" icon="x-circle" :loading="busy === 'reject'" :disabled="!!busy || !open" :disabled-reason="!open ? 'این درخواست منتظر بررسی نیست' : undefined" @click="rejectAsk = true">رد درخواست</Button>
            </div>
          </div>
          <span class="vf-hint">
            نتیجه با پیامک به مشتری خبر داده می‌شود.<template v-if="isDesktop"> متن پیامک از «متن‌ها و پیامک‌ها» می‌آید.</template>
          </span>
        </section>
      </component>
    </div>
    <!-- DESIGN REVIEW NEEDED: F-UI-13 -->
    <FormDialog v-if="reviseOpen" title="درخواست اصلاح مدارک" submit-label="فرستادن درخواست اصلاح" @submit="sendRevise" @close="reviseOpen = false">
      <Select v-model:value="sheet.reason" label="علت اصلاح" placeholder="انتخاب کنید" :options="fx.reasons" :error="sheet.error || undefined" @change="sheet.error = ''" />
      <TextField v-model:value="sheet.message" label="توضیح برای مشتری" multiline :rows="3" :placeholder="fx.messagePlaceholder" help="مشتری این متن را در صفحه احراز و پیامک می‌بیند." />
    </FormDialog>
    <ConfirmDialog v-if="rejectAsk" title="رد درخواست احراز؟" confirm-label="رد درخواست" danger require-reason :reason-options="reasonLabels" @cancel="rejectAsk = false" @confirm="reject">
      درخواست رد می‌شود و نتیجه با پیامک به مشتری خبر داده می‌شود.
    </ConfirmDialog>

    <!-- Mobile: next in queue -->
    <section v-if="!isDesktop" class="vf-next">
      <b class="vf-card__title">بعدی در صف</b>
      <RouterLink v-for="q in fx.mobile.next" :key="q.id" :to="{ query: { request: q.id } }" class="vf-n">
        <span class="vf-n__text">
          <b class="vf-n__name">{{ q.name }}</b>
          <small class="vf-n__meta">{{ q.level }}، {{ q.reason }}</small>
        </span>
        <span class="vf-n__wait">{{ q.wait }}</span>
      </RouterLink>
    </section>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.vf-h1 {
  margin: 0;
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
.vf-mhead {
  display: flex;
  align-items: center;
  gap: 6px;
}
.vf-mhead__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.vf-mhead__meta {
  font-size: 12px;
  color: var(--fg-3);
}
.vf-grid,
.vf-detail {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.vf-cols {
  display: contents;
}
.vf-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  min-width: 0;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.vf-card__title {
  font-size: 14px;
  font-weight: 800;
}
.vf-docs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.vf-doc {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  aspect-ratio: 4 / 3;
  border-radius: 14px;
  background: var(--surface-2);
  color: var(--fg-3);
  font-size: 12px;
  text-align: center;
}
.vf-fields,
.vf-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.vf-actions__rest {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.vf-hint {
  font-size: 11.5px;
  color: var(--fg-3);
}
.vf-next {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.vf-n {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
  color: var(--fg);
  text-decoration: none;
}
.vf-n__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
}
.vf-n__name {
  font-size: 13.5px;
  font-weight: 800;
}
.vf-n__meta,
.vf-n__wait {
  font-size: 11.5px;
  color: var(--fg-3);
}

@media (min-width: 1200px) {
  .vf-h1 {
    font-size: 24px;
    line-height: 36px;
  }
  .vf-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }
  .vf-head__text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .vf-sub {
    margin: 0;
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }
  .vf-grid {
    display: grid;
    grid-template-columns: 320px minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }
  .vf-queue {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .vf-q {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px 14px;
    background: var(--surface);
    border: 1.5px solid var(--line);
    border-radius: 16px;
    color: var(--fg);
    text-decoration: none;
  }
  .vf-q.is-on {
    border-color: var(--brand);
  }
  .vf-q__top {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .vf-q__name {
    flex-grow: 1;
    font-size: 14px;
    line-height: 22px;
    font-weight: 800;
  }
  .vf-q__wait {
    font-size: 11.5px;
    color: var(--fg-3);
  }
  .vf-q__phone {
    font-size: 12px;
    color: var(--fg-3);
    text-align: end; /* LTR phone/code block: the visual right */
  }
  .vf-q__chips {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .vf-detail {
    padding: 18px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 20px;
  }
  .vf-dhead {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .vf-dhead__text {
    display: flex;
    flex-direction: column;
    flex-grow: 1;
  }
  .vf-dhead__title {
    font-size: 18px;
    line-height: 28px;
    font-weight: 900;
  }
  .vf-dhead__meta {
    font-size: 12.5px;
    color: var(--fg-3);
  }
  .vf-cols {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }
  .vf-card {
    padding: 0;
    background: none;
    border: 0;
    border-radius: 0;
  }
  .vf-decide {
    padding: 14px;
    background: var(--surface-2);
    border-radius: 16px;
  }
  .vf-fields {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .vf-actions {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 8px;
  }
  .vf-actions__rest {
    display: contents;
  }
}
</style>
