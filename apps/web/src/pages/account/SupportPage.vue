<script setup lang="ts">
// s4-account-support (C05): ticket list with open/closed filter, FAQ; desktop shows the open ticket beside the list.
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ContextFilter from '@/components/ContextFilter.vue'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import { Accordion, Button, ChatBubble, ChatComposer, Icon, Select, StatusChip, Tabs, TextField, TicketItem } from '@/ds'
import { useScreen } from '@/fixtures'
import { faDigits } from '@/lib/format'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { notConnected, toast } from '@/lib/toast'
import { openChat } from '@/lib/chat'
import { errorMessage } from '@/lib/api'
import { faWhen, ordersList } from '@/lib/orders'
import { bubbles, customerChip, myTicket, myTickets, statusTone, supportInfo, ticketCreate, ticketReply } from '@/lib/support'
import { fixturesOn } from '@/fixtures'
import { TICKET_CATEGORY_FA } from '@bixyshop/shared'

type Fixture = typeof import('@/fixtures/screens/s4-account-support').default
// BIXY-06 loader: the customer's tickets (open and closed), the curated FAQ and support hours, the orders for the
// new-ticket form, and the newest ticket's thread for the desktop panel.
async function load(): Promise<Fixture> {
  const [open, closed, info, orders] = await Promise.all([myTickets('open'), myTickets('closed'), supportInfo(), ordersList(1)])
  const all = [...open.tickets, ...closed.tickets]
  const first = all[0] ? await myTicket(all[0].id) : null
  const t = first?.ticket
  return {
    orders: orders.orders.map((o) => ({ id: String(o.number), date: faWhen(o.createdAt), rows: o.lines.length })),
    cartCount: 0,
    user: 'حساب من',
    tickets: all.map((x) => ({ id: String(x.number), subject: x.subject, orderRef: x.orderRef ?? undefined, rowRef: x.rowRef ?? undefined, status: customerChip(x.status), updated: faWhen(x.updatedAt), unread: x.unread })),
    faq: info.faq,
    hours: { title: 'ساعت پاسخ‌گویی', text: info.hours.note },
    thread: t
      ? {
          ticketId: String(t.number),
          subject: t.subject,
          orderRef: t.orderRef ?? '',
          rowRef: t.rowRef ?? '',
          created: faWhen(t.createdAt),
          statusTone: statusTone(t.status),
          statusLabel: t.statusFa,
          messages: [{ sender: 'system', text: `تیکت ${t.number} ساخته شد، ${faWhen(t.createdAt)}` }, ...bubbles(t.messages)],
          note: `ساعت پاسخ‌گویی: ${info.hours.note}`,
          canReply: t.canReply,
        }
      : null,
  } as unknown as Fixture
}

const { data: fx, state: screen, retry } = useScreen<Fixture>('s4-account-support', { load, isEmpty: (d) => !d.tickets.length })
const router = useRouter()
// Live messages may carry a screenshot (the board's sample has none).
type Message = Fixture['thread']['messages'][number] & { attachment?: { id: string; fileName: string } | null }
const thread = computed(() => (fx.value?.thread?.messages ?? []) as Message[])

useShell(() => ({ tab: 4, user: fx.value?.user ?? null, cartCount: fx.value?.cartCount ?? null }))

// API: GET /account/tickets?state=open|closed — the filter is server-side; until then the loaded list is narrowed here.
// D21: a closed ticket is counted and listed under «بسته» only (the board listed all three under «باز»).
const filter = ref(0)
const isClosed = (t: { status: string }) => t.status === 'closed'
const tickets = computed(() => (fx.value?.tickets ?? []).filter((t) => isClosed(t) === (filter.value === 1)))
const filterTabs = computed(() => {
  const all = fx.value?.tickets ?? []
  const closed = all.filter(isClosed).length
  return [
    { label: 'باز', count: all.length - closed },
    { label: 'بسته', count: closed },
  ]
})

const faqOpen = ref(0)

// C2: opened from an order («درخواست از پشتیبانی برای این سفارش»): /account/support/new?order=1042&row=2.
const route = useRoute()
const orderContext = computed(() => {
  const o = route.query.order
  if (typeof o !== 'string' || !/^\d+$/.test(o)) return ''
  return `#${o}`
})
const rowContext = computed(() => (typeof route.query.row === 'string' && /^\d+$/.test(route.query.row) ? `، ردیف ${faDigits(route.query.row)}` : ''))

const draft = ref('')
async function send(text: string) {
  nextTick(() => (draft.value = text))
  if (fixturesOn) return notConnected('SupportPage:send')
  try {
    await ticketReply(fx.value!.thread.ticketId, text)
    draft.value = ''
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  }
}

// V-05: live chat is the main channel; from an order it carries the order and row.
function startChat() {
  const order = orderContext.value ? String(route.query.order) : undefined
  openChat(order ? { order, row: rowContext.value ? String(route.query.row) : undefined } : undefined)
}

// F-UI-06 «تیکت جدید» (BIXY-06 wires it). /account/support/new opens it, prefilled from ?order=&row= (C2).
// Subjects are the PRD §8.1 categories (+ «کیف پول» of the design); the server sets the priority.
// Screenshots are added on the ticket page after it is created (DECISIONS 2026-12-17, PRD §8.1 vs business rules §10).
const subjects = Object.entries(TICKET_CATEGORY_FA).map(([value, label]) => ({ value, label }))
const sendingTicket = ref(false)
const ticketOpen = ref(false)
const ticket = ref({ subject: '', order: '', row: '', message: '' })
const ticketError = ref<{ subject?: string; message?: string }>({})
// An order from the link that is not in the loaded list (older orders) is still offered, with the linked row.
const linked = computed(() => (orderContext.value ? String(route.query.order) : ''))
const orders = computed(() => {
  const list = fx.value?.orders ?? []
  return linked.value && !list.some((o) => o.id === linked.value) ? [...list, { id: linked.value, date: '', rows: rowContext.value ? Number(route.query.row) : 0 }] : list
})
const orderOptions = computed(() => [
  { value: '', label: 'بدون سفارش' },
  ...orders.value.map((o) => ({ value: o.id, label: o.date ? `سفارش #${o.id}، ${o.date}` : `سفارش #${o.id}` })),
])
const rowOptions = computed(() => {
  const n = orders.value.find((x) => x.id === ticket.value.order)?.rows ?? 0
  return [{ value: '', label: 'همه‌ی ردیف‌ها' }, ...Array.from({ length: n }, (_, i) => ({ value: String(i + 1), label: `ردیف ${i + 1}` }))]
})
watch(
  () => ticket.value.order,
  () => {
    if (!rowOptions.value.some((r) => r.value === ticket.value.row)) ticket.value.row = ''
  },
)
function newTicket() {
  const q = route.query
  const order = orderContext.value ? String(q.order) : ''
  const row = order && rowContext.value ? String(q.row) : ''
  ticket.value = { subject: order ? 'not_delivered' : '', order, row, message: '' }
  ticketError.value = {}
  ticketOpen.value = true
}
function sendTicket() {
  ticketError.value = {
    subject: ticket.value.subject ? undefined : 'موضوع را انتخاب کنید.',
    message: ticket.value.message.trim() ? undefined : 'پیامتان را بنویسید.',
  }
  if (ticketError.value.subject || ticketError.value.message) return
  if (fixturesOn) {
    ticketOpen.value = false
    return notConnected('SupportPage:newTicket')
  }
  if (sendingTicket.value) return
  sendingTicket.value = true
  ticketCreate({ category: ticket.value.subject, orderId: ticket.value.order || null, row: ticket.value.row ? Number(ticket.value.row) : null, message: ticket.value.message.trim() })
    .then(({ ticket: t }) => {
      ticketOpen.value = false
      toast(`تیکت ${faDigits(t.number)} ثبت شد.`)
      return router.push({ name: 'account-support-chat', params: { ticketId: String(t.number) } })
    })
    .catch((e) => toast(errorMessage(e), 'err'))
    .finally(() => (sendingTicket.value = false))
}
watch(
  fx,
  (f) => {
    if (route.name === 'account-support-new' && !ticketOpen.value && (f || screen.value === 'empty')) newTicket()
  },
  { immediate: true },
)
// The chat's ticket fallback only changes the route while this page stays open.
watch(() => route.name, (n) => n === 'account-support-new' && !ticketOpen.value && screen.value !== 'loading' && newTicket())
// A customer without tickets lands on the empty state; the form from an order link still opens.
watch(screen, (s) => s === 'empty' && route.name === 'account-support-new' && !ticketOpen.value && newTicket())
</script>

<template>
  <main v-if="fx && screen !== 'empty'" class="acct-page">
    <ContextFilter v-if="orderContext" text="درخواست پشتیبانی برای سفارش" :value="orderContext" :suffix="rowContext" :all-to="{ name: 'account-support' }" />
    <div v-if="isDesktop" class="sup-head">
      <h1 class="sup-title">پشتیبانی</h1>
      <div class="sup-actions">
        <Button variant="secondary" size="md" icon="plus" @click="newTicket">تیکت جدید</Button>
        <Button variant="primary" size="md" icon="chat" @click="startChat">شروع گفت‌وگو</Button>
      </div>
    </div>

    <div class="sup-grid">
      <div class="sup-col">
        <section class="sup-list" aria-labelledby="sup-tickets">
          <div v-if="!isDesktop" class="sup-head">
            <h2 id="sup-tickets" class="sup-title">تیکت‌ها</h2>
            <div class="sup-actions">
              <Button variant="secondary" size="md" icon="plus" @click="newTicket">تیکت جدید</Button>
              <Button variant="primary" size="md" icon="chat" @click="startChat">شروع گفت‌وگو</Button>
            </div>
          </div>
          <h2 v-else id="sup-tickets" class="bx-sr">تیکت‌ها</h2>
          <Tabs v-model:active="filter" :items="filterTabs" />
          <div class="sup-tickets">
            <TicketItem
              v-for="t in tickets"
              :key="t.id"
              :subject="t.subject"
              :order-ref="t.orderRef"
              :row-ref="t.rowRef"
              :status="t.status"
              :updated="t.updated"
              :unread="t.unread"
              :to="{ name: 'account-support-chat', params: { ticketId: t.id } }"
            />
          </div>
          <NoResults v-if="!tickets.length" @clear="filter = 0" />
        </section>

        <section class="sup-faq" aria-labelledby="sup-faq">
          <h2 id="sup-faq" class="sup-faq__title">پرسش‌های رایج</h2>
          <Accordion v-model:open="faqOpen" :items="fx.faq" />
        </section>

        <section v-if="!isDesktop" class="sup-hours">
          <span class="sup-hours__icon"><Icon name="clock" :size="18" /></span>
          <div class="sup-hours__text">
            <b>{{ fx.hours.title }}</b>
            <span>{{ fx.hours.text }}</span>
          </div>
        </section>
      </div>

      <section v-if="isDesktop && fx.thread" class="sup-thread" aria-labelledby="sup-thread">
        <header class="sup-thread__head">
          <div class="sup-thread__meta">
            <h2 id="sup-thread" class="sup-thread__subject">{{ fx.thread.subject }}</h2>
            <span class="sup-thread__sub"><template v-if="fx.thread.orderRef">سفارش <bdi class="bx-id">#{{ fx.thread.orderRef }}</bdi>، </template><template v-if="fx.thread.rowRef">ردیف <bdi class="bx-id">{{ fx.thread.rowRef }}</bdi>، </template>ساخته‌شده {{ fx.thread.created }}</span>
          </div>
          <StatusChip :tone="fx.thread.statusTone" size="sm">{{ fx.thread.statusLabel }}</StatusChip>
          <Button v-if="fx.thread.orderRef" variant="ghost" size="sm" icon="receipt" :to="{ name: 'account-order', params: { orderId: fx.thread.orderRef } }">جزئیات سفارش</Button>
        </header>
        <div class="sup-thread__body">
          <ChatBubble v-for="(m, i) in thread" :key="i" :sender="m.sender" :name="m.name" :time="m.time"><a v-if="m.attachment" class="sup-file" :href="`/api/support/attachments/${m.attachment.id}`" download>{{ m.text }}</a><template v-else>{{ m.text }}</template></ChatBubble>
        </div>
        <div class="sup-thread__foot">
          <ChatComposer v-if="(fx.thread as { canReply?: boolean }).canReply !== false" v-model:value="draft" :note="fx.thread.note" @send="send" />
          <p v-else class="sup-thread__sub">این تیکت بسته شده است. برای ادامه، تیکت تازه بزنید.</p>
        </div>
      </section>
    </div>
  </main>
  <PageState v-else :state="screen" :empty="{ title: 'تیکتی ندارید', text: 'سؤال یا مشکلی دارید؟' }" @retry="retry">
    <!-- QA-09 (V-05): chat first, the ticket second, as in the page head -->
    <template #action>
      <div class="sup-actions sup-actions--empty">
        <Button variant="primary" icon="chat" @click="startChat">شروع گفت‌وگو</Button>
        <Button variant="secondary" icon="plus" @click="newTicket">تیکت جدید</Button>
      </div>
    </template>
  </PageState>
  <!-- DESIGN REVIEW NEEDED: F-UI-06 -->
  <FormDialog v-if="ticketOpen" title="تیکت جدید" submit-label="فرستادن تیکت" @submit="sendTicket" @close="ticketOpen = false">
    <Select v-model:value="ticket.subject" label="موضوع" placeholder="انتخاب کنید" :options="subjects" :error="ticketError.subject" />
    <Select v-model:value="ticket.order" label="سفارش" placeholder="اختیاری" :options="orderOptions" />
    <Select v-if="ticket.order" v-model:value="ticket.row" label="ردیف" :options="rowOptions" help="اگر مشکل فقط یک اکانت است، ردیفش را انتخاب کنید." />
    <TextField v-model:value="ticket.message" label="پیام" required multiline :rows="4" :error="ticketError.message" placeholder="مشکل یا سؤالتان را بنویسید" />
  </FormDialog>
</template>

<style scoped>
.sup-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); flex-wrap: wrap; }
.sup-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.sup-title { font-size: 18px; line-height: 28px; font-weight: 800; }
.sup-actions--empty { justify-content: center; }
.sup-file { color: inherit; text-decoration: underline; }

.sup-grid, .sup-col { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.sup-list { display: flex; flex-direction: column; gap: var(--space-3); min-width: 0; }
.sup-tickets { display: flex; flex-direction: column; gap: 10px; }

.sup-faq { display: flex; flex-direction: column; gap: var(--space-3); }
.sup-faq__title { font-size: 18px; line-height: 28px; font-weight: 800; }

.sup-hours { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-4); background: var(--surface); border: 1px solid var(--line); border-radius: 20px; }
.sup-hours__icon { width: 40px; height: 40px; border-radius: 12px; background: var(--brand-soft); color: var(--brand-fg); display: grid; place-items: center; flex: none; }
.sup-hours__text { display: flex; flex-direction: column; gap: 2px; }
.sup-hours__text b { font-size: 14px; line-height: 22px; font-weight: 800; }
.sup-hours__text span { font-size: 12px; line-height: 20px; color: var(--fg-2); }

@media (min-width: 1200px) {
  .sup-head { gap: var(--space-3); }
  .sup-title { font-size: 24px; line-height: 36px; font-weight: 900; }

  .sup-grid { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.4fr); gap: var(--space-4); align-items: stretch; }
  .sup-col { gap: var(--space-3); }
  .sup-tickets { gap: var(--space-3); }
  .sup-faq { gap: 10px; margin-top: var(--space-2); }
  .sup-faq__title { font-size: 16px; line-height: 26px; }

  .sup-thread { display: flex; flex-direction: column; min-height: 640px; background: var(--surface); border: 1px solid var(--line); border-radius: 24px; overflow: hidden; }
  .sup-thread__head { display: flex; align-items: center; gap: var(--space-3); padding: 14px 20px; border-bottom: 1px solid var(--line); }
  .sup-thread__meta { display: flex; flex-direction: column; flex-grow: 1; min-width: 0; }
  .sup-thread__subject { font-size: 16px; line-height: 26px; font-weight: 800; }
  .sup-thread__sub { font-size: 12px; line-height: 18px; color: var(--fg-3); }
  .sup-thread__body { flex-grow: 1; display: flex; flex-direction: column; gap: var(--space-3); padding: 20px; background: var(--bg); }
  .sup-thread__foot { padding: 14px 20px; border-top: 1px solid var(--line); }
}
</style>
