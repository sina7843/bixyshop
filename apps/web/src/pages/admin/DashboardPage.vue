<script setup lang="ts">
// s5-admin-dashboard: admin dashboard (stage5/DashMobile.dc.html, stage5/Main.dc.html). BIXY-07: role-filtered figures
// from GET /api/admin/dashboard (IRR on the wire, toman on screen), recent orders, alerts and the margin report.
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { Button, FulfillmentChip, Icon, Notice, PaymentChip, SegmentedControl, Select, StatCard, TextField, formatToman } from '@/ds'
import { fixturesOn, useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { errorMessage } from '@/lib/api'
import { toast } from '@/lib/toast'
import { faDigits } from '@/lib/format'
import { adminOrders, faWhen, orderChip, paymentChip, toman } from '@/lib/orders'
import { alertAck, dashboardGet, marginGet, marginPct, marginUrl, tomanText, type Dashboard, type MarginGroup, type MarginRow, type Range } from '@/lib/ops'

type Sample = typeof import('@/fixtures/screens/s5-admin-dashboard').default
type Fx = Sample & { api?: Dashboard }
const RANGES = [
  { value: 'today', label: 'امروز' },
  { value: 'week', label: '۷ روز' },
  { value: 'month', label: '۳۰ روز' },
]
const range = ref<string>('today')

const fa = (n: number) => faDigits(n)
const jalaliToday = () => new Date().toLocaleDateString('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Tehran' })
const million = (irr: string) => (Number(BigInt(irr) / 100_000n) / 100).toLocaleString('fa-IR', { maximumFractionDigits: 1 })

async function load(): Promise<Fx> {
  const d = await dashboardGet(range.value as Range)
  const recent = (await adminOrders('all').catch(() => ({ orders: [] }))).orders.slice(0, 6).map((o) => {
    const pay = paymentChip(o.status)
    return { id: String(o.number), ago: faWhen(o.createdAt), phone: o.phone, items: o.lines.map((l) => `${l.label} ${l.gameName}`).join('، '), total: toman(o.totalIrr), payment: pay, ful: pay === 'confirmed' ? orderChip(o.lines) : null }
  })
  const stats: { icon: string; tone: string; label: string; value: string; hint: string }[] = []
  if (d.sales) {
    stats.push({ icon: 'dollar', tone: 'brand', label: 'فروش (تومان)', value: tomanText(d.sales.grossIrr), hint: `${fa(d.sales.orders)} سفارش پرداخت‌شده` })
    stats.push({ icon: 'percent', tone: 'ok', label: 'سود ناخالص مورد انتظار (تومان)', value: tomanText(d.sales.expectedMarginIrr), hint: d.sales.costUnknownUnits ? `${fa(d.sales.costUnknownUnits)} قلم بدون هزینه‌ی ثبت‌شده` : `فروش خالص ${tomanText(d.sales.netIrr)} تومان` })
  }
  if (d.queue) stats.push({ icon: 'layers', tone: 'brand', label: 'ردیف در صف', value: fa(d.queue.open), hint: `${fa(d.queue.unassigned)} ردیف بدون مسئول` })
  if (d.kyc) stats.push({ icon: 'shield', tone: 'warn', label: 'احراز منتظر بررسی', value: fa(d.kyc.waiting), hint: d.kyc.oldestAt ? `قدیمی‌ترین: ${faWhen(d.kyc.oldestAt)}` : 'صف خالی است' })
  if (d.tickets) stats.push({ icon: 'chat', tone: 'warn', label: 'تیکت بی‌پاسخ', value: fa(d.tickets.unanswered), hint: d.tickets.oldestAt ? `قدیمی‌ترین: ${faWhen(d.tickets.oldestAt)}` : 'همه پاسخ گرفته‌اند' })
  const tasks: Sample['tasks'] = []
  if (d.kyc) tasks.push({ icon: 'shield', label: 'احراز منتظر بررسی', count: fa(d.kyc.waiting), to: '/admin/verification' })
  if (d.tickets) tasks.push({ icon: 'chat', label: 'تیکت بی‌پاسخ', count: fa(d.tickets.unanswered), to: '/admin/tickets' })
  if (d.queue) tasks.push({ icon: 'alert', label: 'ردیف نیازمند پیگیری', count: fa(d.queue.followup + d.queue.overdue), to: '/admin/queue' })
  if (d.refunds) tasks.push({ icon: 'refresh', label: 'برگشت وجه منتظر تأیید', count: fa(d.refunds.requested), to: '/admin/wallet' })
  if (d.incidents) tasks.push({ icon: 'alert', label: 'پرداخت بی‌پاسخ از درگاه', count: fa(d.incidents.paymentsUnknown), to: '/admin/orders' })
  // Last 7 Tehran days of paid sales (million toman); days without a sale are 0.
  const byDay = new Map((d.sales?.days ?? []).map((x) => [x.day, x.gross]))
  const now = Date.now()
  const week = Array.from({ length: 7 }, (_, i) => new Date(now - (6 - i) * 86_400_000))
  const key = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(x)
  const max = week.reduce((m, x) => (BigInt(byDay.get(key(x)) ?? '0') > m ? BigInt(byDay.get(key(x)) ?? '0') : m), 1n)
  const days = d.sales
    ? week.map((x, i) => {
        const g = byDay.get(key(x)) ?? '0'
        return { l: i === 6 ? 'امروز' : x.toLocaleDateString('fa-IR-u-ca-persian', { weekday: 'narrow', timeZone: 'Asia/Tehran' }), v: million(g), h: `${Math.max(2, Number((BigInt(g) * 100n) / max))}%`, today: i === 6 }
      })
    : []
  const first = d.switches.salePaused ? { title: 'فروش با توقف اضطراری بسته است', text: 'تا برداشتن توقف در «ماژول‌ها» هیچ سفارشی ثبت نمی‌شود؛ سفارش‌های پرداخت‌شده انجام می‌شوند.' } : d.switches.checkoutPaused ? { title: 'ثبت سفارش و پرداخت موقتاً متوقف است', text: 'فروشگاه دیده می‌شود ولی سفارش تازه و پرداخت پذیرفته نمی‌شود.' } : d.alerts[0] ? { title: 'هشدار عملیاتی', text: d.alerts[0].text } : null
  const view = { subtitle: jalaliToday(), noticeText: first?.text ?? '', stats, recent }
  return { range: range.value, ranges: RANGES, noticeTitle: first?.title ?? '', tasks, chartUnit: 'میلیون تومان', days, mobile: view, desktop: view, api: d } as unknown as Fx
}

const { data: fx, state: screen, retry } = useScreen<Fx>('s5-admin-dashboard', { load })
const view = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile) : null))
const live = computed(() => fx.value?.api ?? null)
watch(fx, (f) => f && !f.api && (range.value = f.range), { immediate: true })
watch(range, (r, old) => {
  if (!fixturesOn && old && r !== fx.value?.range) void retry()
  if (live.value) void loadReport(1)
})

async function ack(id: string) {
  try {
    await alertAck(id)
    toast('هشدار دیده شد')
    void retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  }
}

// Margin report (finance, pricing, super admin): by game / package / batch, Tehran dates, paged, CSV without sensitive values.
const canReport = computed(() => !!live.value?.sales)
const group = ref<MarginGroup>('package')
const q = ref('')
const page = ref(1)
const report = ref<{ rows: MarginRow[]; hasMore: boolean } | null>(null)
const reportError = ref('')
async function loadReport(p = page.value) {
  if (!canReport.value) return
  page.value = p
  reportError.value = ''
  try {
    report.value = await marginGet({ group: group.value, range: range.value as Range, q: q.value.trim() || undefined, page: p })
  } catch (e) {
    reportError.value = errorMessage(e)
  }
}
watch(canReport, (c) => c && void loadReport(1), { immediate: true })
watch(group, () => void loadReport(1))
const csvHref = computed(() => marginUrl({ group: group.value, range: range.value as Range, q: q.value.trim() || undefined, csv: true }))
const GROUPS = [
  { value: 'package', label: 'بسته' },
  { value: 'game', label: 'بازی' },
  { value: 'batch', label: 'محموله' },
]
</script>

<template>
  <main v-if="fx && view" class="adm-page">
    <div class="dash-head">
      <div class="dash-head__text">
        <h1>داشبورد</h1>
        <p>{{ view.subtitle }}</p>
      </div>
      <SegmentedControl v-model:value="range" size="sm" label="بازه زمانی" :options="fx.ranges" />
    </div>

    <Notice v-if="fx.noticeTitle" tone="warn" :title="fx.noticeTitle">{{ view.noticeText }}</Notice>

    <div class="dash-stats">
      <StatCard v-for="s in view.stats" :key="s.label" :icon="s.icon" :tone="(s.tone as 'brand' | 'ok' | 'warn' | 'err')" :label="s.label" :value="s.value" :hint="s.hint" />
    </div>

    <div class="dash-mid">
      <section class="dash-card dash-tasks" aria-labelledby="dash-tasks-h">
        <h2 id="dash-tasks-h">کارهای منتظر</h2>
        <RouterLink v-for="t in fx.tasks" :key="t.label" :to="t.to" class="dash-task">
          <span class="dash-task__icon"><Icon :name="t.icon" :size="18" /></span>
          <span class="dash-task__label">{{ t.label }}</span>
          <b>{{ t.count }}</b>
          <Icon name="chevron-left" :size="18" />
        </RouterLink>
      </section>

      <section v-if="fx.days.length" class="dash-card dash-chart" aria-labelledby="dash-chart-h">
        <div class="dash-chart__head">
          <h2 id="dash-chart-h">فروش ۷ روز اخیر</h2>
          <span>{{ fx.chartUnit }}</span>
        </div>
        <div class="dash-bars">
          <div v-for="d in fx.days" :key="d.l" class="dash-bar">
            <span class="dash-bar__v">{{ d.v }}</span>
            <div :class="['dash-bar__fill', { 'is-today': d.today }]" :style="{ height: d.h }"></div>
            <span class="dash-bar__l">{{ d.l }}</span>
          </div>
        </div>
      </section>
    </div>

    <section class="dash-recent" aria-labelledby="dash-recent-h">
      <div class="dash-recent__head">
        <h2 id="dash-recent-h">آخرین سفارش‌ها</h2>
        <RouterLink to="/admin/orders" class="dash-all">{{ isDesktop ? 'همه سفارش‌ها' : 'همه' }}</RouterLink>
      </div>

      <div v-if="isDesktop" class="dash-table" tabindex="0" role="region" aria-label="جدول، با اسکرول افقی">
        <table>
          <thead>
            <tr>
              <th scope="col">سفارش</th>
              <th scope="col">مشتری</th>
              <th scope="col">اقلام</th>
              <th scope="col">مبلغ (تومان)</th>
              <th scope="col">پرداخت</th>
              <th scope="col">انجام</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in view.recent" :key="r.id">
              <td>
                <RouterLink :to="`/admin/orders/${r.id}`" class="dash-table__id"><bdi class="bx-id">#{{ r.id }}</bdi></RouterLink>
                <div class="dash-table__ago">{{ r.ago }}</div>
              </td>
              <td><bdi class="bx-id">{{ r.phone }}</bdi></td>
              <td class="dash-table__items">{{ r.items }}</td>
              <td class="dash-table__total">{{ formatToman(r.total) }}</td>
              <td><PaymentChip :status="r.payment" size="sm" /></td>
              <td><FulfillmentChip v-if="r.ful" :status="r.ful" size="sm" /></td>
            </tr>
          </tbody>
        </table>
      </div>

      <template v-else>
        <RouterLink v-for="r in view.recent" :key="r.id" :to="`/admin/orders/${r.id}`" class="dash-order">
          <div class="dash-order__top">
            <b><bdi class="bx-id">#{{ r.id }}</bdi></b>
            <span>{{ r.ago }}</span>
          </div>
          <span class="dash-order__items">{{ r.items }}</span>
          <div class="dash-order__foot">
            <b>{{ formatToman(r.total) }} <span>تومان</span></b>
            <PaymentChip :status="r.payment" size="sm" />
            <FulfillmentChip v-if="r.ful" :status="r.ful" size="sm" />
          </div>
        </RouterLink>
      </template>
    </section>

    <!-- BIXY-07, real API only (no board yet): DESIGN REVIEW NEEDED -->
    <template v-if="live">
      <section v-if="live.alerts.length" class="dash-card dash-list" aria-labelledby="dash-alerts-h">
        <h2 id="dash-alerts-h">هشدارهای عملیاتی</h2>
        <div v-for="a in live.alerts" :key="a.id" class="dash-row">
          <Icon :name="a.severity === 'critical' ? 'alert' : 'clock'" :size="18" />
          <span class="dash-row__text">{{ a.text }} <small>{{ faWhen(a.createdAt) }}</small></span>
          <Button variant="ghost" size="sm" @click="ack(a.id)">دیدم</Button>
        </div>
      </section>

      <section v-if="live.lowStock?.length || live.providersDown?.length" class="dash-card dash-list" aria-labelledby="dash-ops-h">
        <h2 id="dash-ops-h">موجودی و سرویس‌ها</h2>
        <div v-for="s in live.lowStock" :key="s.id" class="dash-row">
          <Icon name="layers" :size="18" />
          <span class="dash-row__text">موجودی کم: <bdi dir="ltr">{{ s.game }}</bdi> {{ s.label }}، {{ fa(s.available) }} از آستانه‌ی {{ fa(s.threshold) }}</span>
        </div>
        <div v-for="p in live.providersDown" :key="p.provider" class="dash-row">
          <Icon name="alert" :size="18" />
          <span class="dash-row__text">سرویس {{ p.kind }} <bdi dir="ltr">{{ p.provider }}</bdi>: {{ p.status === 'down' ? 'قطع' : 'کند' }}</span>
        </div>
      </section>

      <section v-if="canReport" class="dash-card dash-report" aria-labelledby="dash-report-h">
        <div class="dash-recent__head">
          <h2 id="dash-report-h">سود ناخالص مورد انتظار</h2>
          <a class="dash-all" :href="csvHref" download>خروجی CSV</a>
        </div>
        <p class="dash-report__note">مبلغ‌ها تومان‌اند (هر تومان ۱۰ ریال). هزینه از قیمت تمام‌شده‌ی واقعی محموله‌ها است، نه ارزش اسمی. فایل CSV فقط جمع‌ها را دارد و به ریال است.</p>
        <div class="dash-report__tools">
          <Select v-model:value="group" size="sm" label="گروه‌بندی" :options="GROUPS" />
          <TextField v-model:value="q" label="جست‌وجوی بازی یا بسته" @keydown.enter="loadReport(1)" />
          <Button variant="secondary" size="sm" icon="search" @click="loadReport(1)">جست‌وجو</Button>
        </div>
        <p v-if="reportError" role="alert" class="dash-report__note">{{ reportError }}</p>
        <p v-else-if="report && !report.rows.length" class="dash-report__note">در این بازه فروشی ثبت نشده است.</p>
        <div v-else-if="report" class="dash-table dash-table--always" tabindex="0" role="region" aria-label="جدول سود، با اسکرول افقی">
          <table>
            <thead>
              <tr>
                <th scope="col">{{ GROUPS.find((g) => g.value === group)?.label }}</th>
                <th scope="col">سفارش</th>
                <th scope="col">تعداد</th>
                <th scope="col">فروش (تومان)</th>
                <th scope="col">برگشتی (تومان)</th>
                <th scope="col">سود مورد انتظار (تومان)</th>
                <th scope="col">حاشیه</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in report.rows" :key="r.key">
                <td><bdi dir="auto">{{ r.name }}</bdi></td>
                <td>{{ fa(r.orders) }}</td>
                <td>{{ fa(r.units) }}</td>
                <td>{{ tomanText(r.revenueIrr) }}</td>
                <td>{{ tomanText(r.refundsIrr) }}</td>
                <td>{{ tomanText(r.expectedMarginIrr) }}<small v-if="r.costUnknownUnits"> ({{ fa(r.costUnknownUnits) }} قلم بدون هزینه)</small></td>
                <td>{{ marginPct(r.marginBp) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="report && (page > 1 || report.hasMore)" class="dash-report__tools">
          <Button variant="ghost" size="sm" :disabled="page <= 1" @click="loadReport(page - 1)">صفحه‌ی قبل</Button>
          <span>صفحه‌ی {{ fa(page) }}</span>
          <Button variant="ghost" size="sm" :disabled="!report.hasMore" @click="loadReport(page + 1)">صفحه‌ی بعد</Button>
        </div>
      </section>
    </template>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
h1,
h2,
p {
  margin: 0;
}

.dash-list,
.dash-report {
  gap: 8px;
}
.dash-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 4px 10px;
  border-radius: 12px;
  background: var(--surface-2);
}
.dash-row__text {
  flex-grow: 1;
  font-size: 13px;
  line-height: 20px;
}
.dash-row__text small,
.dash-report__note {
  font-size: 12px;
  color: var(--fg-3);
}
.dash-report__tools {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  flex-wrap: wrap;
}
.dash-table--always {
  overflow-x: auto;
}
.dash-table--always table {
  width: 100%;
  min-width: 720px;
  border-collapse: collapse;
  font-size: 13px;
}
.dash-table--always th,
.dash-table--always td {
  padding: 8px 10px;
  text-align: start;
  border-bottom: 1px solid var(--line);
}

.dash-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.dash-head__text {
  display: flex;
  flex-direction: column;
}
.dash-head h1 {
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
.dash-head p {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}

.dash-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.dash-mid {
  display: contents;
}

.dash-card {
  display: flex;
  flex-direction: column;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.dash-card h2,
.dash-recent h2 {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}

.dash-tasks {
  gap: 6px;
}
.dash-tasks h2 {
  margin-bottom: 4px;
}
.dash-task {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 4px 10px;
  border-radius: 12px;
  color: var(--fg);
  text-decoration: none;
  background: var(--surface-2);
}
.dash-task__icon {
  display: contents;
}
.dash-task__label {
  flex-grow: 1;
  font-size: 13px;
  line-height: 20px;
  font-weight: 700;
}
.dash-task b {
  font-size: 14px;
  font-weight: 900;
}

.dash-chart {
  gap: 10px;
}
.dash-chart__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.dash-chart__head span {
  font-size: 11.5px;
  color: var(--fg-3);
}
.dash-bars {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
  align-items: end;
  height: 130px;
}
.dash-bar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  height: 100%;
  justify-content: flex-end;
}
.dash-bar__v {
  font-size: 11px;
  font-weight: 800;
  color: var(--fg-2);
}
.dash-bar__fill {
  width: 100%;
  border-radius: 6px 6px 3px 3px;
  background: var(--surface-3);
}
.dash-bar__fill.is-today {
  background: var(--brand);
}
.dash-bar__l {
  font-size: 11px;
  color: var(--fg-3);
}

.dash-recent {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dash-recent__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dash-all {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-size: 13px;
  font-weight: 700;
  color: var(--brand-fg);
  text-decoration: none;
}

.dash-order {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  color: var(--fg);
  text-decoration: none;
}
.dash-order__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dash-order__top b {
  font-size: 14px;
  font-weight: 800;
}
.dash-order__top span {
  font-size: 11.5px;
  color: var(--fg-3);
}
.dash-order__items {
  font-size: 12.5px;
  line-height: 20px;
  color: var(--fg-2);
}
.dash-order__foot {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.dash-order__foot b {
  font-size: 13px;
  font-weight: 800;
  margin-inline-end: auto;
}
.dash-order__foot b span {
  font-size: 11px;
  font-weight: 500;
  color: var(--fg-3);
}

@media (min-width: 1200px) {
  .dash-head {
    align-items: flex-end;
    gap: 16px;
    flex-wrap: wrap;
  }
  .dash-head__text {
    gap: 2px;
  }
  .dash-head h1 {
    font-size: 24px;
    line-height: 36px;
  }
  .dash-head p {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }

  .dash-stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }

  .dash-mid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
    gap: 16px;
    align-items: stretch;
  }

  .dash-card,
  .dash-recent {
    padding: 16px;
  }
  .dash-card h2,
  .dash-recent h2 {
    font-size: 16px;
    line-height: 26px;
  }

  .dash-task {
    padding: 6px 10px;
  }
  .dash-task__icon {
    width: 32px;
    height: 32px;
    border-radius: 10px;
    background: var(--surface);
    color: var(--fg-2);
    display: grid;
    place-items: center;
    flex: none;
  }

  .dash-chart {
    gap: 12px;
  }
  .dash-chart__head span {
    font-size: 12px;
  }
  .dash-bars {
    flex-grow: 1;
    gap: 10px;
    height: auto;
    min-height: 170px;
  }
  .dash-bar {
    gap: 6px;
  }
  .dash-bar__v,
  .dash-bar__l {
    font-size: 11.5px;
  }
  .dash-bar__fill {
    max-width: 36px;
    border-radius: 8px 8px 4px 4px;
  }

  .dash-recent {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 20px;
  }
  .dash-all {
    display: inline;
    min-height: 0;
  }

  .dash-table {
    overflow-x: auto;
  }
  .dash-table table {
    width: 100%;
    min-width: 860px;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 13px;
    line-height: 20px;
  }
  .dash-table th {
    text-align: start;
    padding: 8px 12px;
    background: var(--surface-2);
    color: var(--fg-2);
    font-size: 12px;
    font-weight: 800;
  }
  .dash-table th:first-child {
    border-radius: 0 10px 10px 0;
  }
  .dash-table th:last-child {
    border-radius: 10px 0 0 10px;
  }
  .dash-table td {
    padding: 10px 12px;
    border-bottom: 1px solid var(--line);
  }
  .dash-table__id {
    color: var(--brand-fg);
    font-weight: 800;
    text-decoration: none;
  }
  .dash-table__ago {
    font-size: 11.5px;
    color: var(--fg-3);
  }
  .dash-table__items {
    color: var(--fg-2);
  }
  .dash-table__total {
    font-weight: 800;
  }
}
</style>
