<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import ContextFilter from '@/components/ContextFilter.vue'
import { faDigits, samePhone } from '@/lib/format'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import {
  Button,
  ChatBubble,
  FilterBar,
  FulfillmentChip,
  IconButton,
  KeyValueList,
  SegmentedControl,
  Select,
  StatusChip,
  Tabs,
  TextField,
  TicketItem,
} from '@/ds'
import { fixturesOn, useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { DEFAULT_LEVELS, levelName } from '@bixyshop/shared'
import { copied, notConnected, toast } from '@/lib/toast'
import { errorMessage } from '@/lib/api'
import { faWhen, orderChip } from '@/lib/orders'
import { adminAck, adminAssign, adminPatch, adminReply, adminTicket, adminTickets, bubbles, cannedFor, staffChip, statusTone, supportStaff, type AdminTab } from '@/lib/support'

type Fixture = typeof import('@/fixtures/screens/s5-admin-tickets').default
const TABS: AdminTab[] = ['unanswered', 'mine', 'waiting', 'closed']

// C2: «پیام به مشتری» opens the list for one customer (?customer=<phone>); ?ticket=<id> picks the open ticket.
const route = useRoute()
const router = useRouter()
const customer = computed(() => (typeof route.query.customer === 'string' ? route.query.customer : ''))
const selected = computed(() => (typeof route.query.ticket === 'string' ? route.query.ticket : ''))
const tab = ref(0)

// BIXY-06 loader: the scoped queue of the active tab (server-side: unassigned + mine, all with `assign`), the open
// ticket with its notes, the customer and order summary support may see, colleagues and approved canned texts.
async function load(): Promise<Fixture> {
  const [list, staffList] = await Promise.all([adminTickets(TABS[tab.value] ?? 'unanswered', customer.value), supportStaff()])
  const id = selected.value || list.tickets[0]?.id
  const d = id ? await adminTicket(id) : null
  if (d) void adminAck(d.ticket.id).catch(() => undefined) // opening = seen; best effort
  const canned = d ? (await cannedFor(d.ticket.id)).texts : []
  const t = d?.ticket
  const line = d?.order && t?.rowRef ? d.order.lines.find((l) => String(l.lineNo) === t.rowRef) : undefined
  const n = list.counts
  return {
    title: 'تیکت‌ها',
    tabsTop: [{ label: 'بی‌پاسخ', count: n.unanswered }, { label: 'مال من', count: n.mine }, { label: 'منتظر مشتری', count: n.waiting }, { label: 'بسته', count: n.closed }],
    tabActive: tab.value,
    searchPlaceholder: 'موضوع، موبایل یا سفارش',
    tickets: list.tickets.map((x) => ({
      id: x.id,
      subject: x.subject,
      orderRef: x.orderRef ?? undefined,
      rowRef: x.rowRef ?? undefined,
      phone: x.phone ?? '',
      status: staffChip(x.status),
      updated: `${faWhen(x.updatedAt)}${x.overdue ? '، مهلت پاسخ گذشته' : x.unread ? '، بی‌پاسخ' : ''}`,
      unread: x.unread,
      to: { query: { ...route.query, ticket: x.id } },
    })),
    ticket: t
      ? {
          id: t.id,
          subject: t.subject,
          customer: d!.customer.name ?? d!.customer.phone ?? 'مهمان',
          orderRef: t.orderRef ?? '',
          status: { tone: statusTone(t.status), label: `${t.statusFa}${t.overdue ? '، مهلت پاسخ گذشته' : ''}` },
          assignee: t.assignee?.id ?? '',
          thread: [
            { kind: 'bubble', sender: 'system', text: `تیکت ${t.number} ساخته شد، ${faWhen(t.createdAt)}` },
            ...bubbles(t.messages, true).map((b, i) => (t.messages[i]!.internal ? { kind: 'note', text: b.text, author: `یادداشت داخلی، ${t.messages[i]!.name ?? 'همکار'}: ` } : { kind: 'bubble', ...b })),
          ],
          reply: '',
        }
      : null,
    mobile: { noteAuthor: 'یادداشت داخلی: ' },
    desktop: { noteAuthor: 'یادداشت داخلی: ' },
    assignees: [{ value: '', label: 'مسئول: هیچ‌کس' }, ...staffList.staff.map((s) => ({ value: s.id, label: `مسئول: ${s.name}` }))],
    modes: [{ value: 'reply', label: 'پاسخ' }, { value: 'note', label: 'یادداشت داخلی' }],
    mode: 'reply',
    canned: canned.map((x) => ({ title: x.title, text: x.text })),
    cust: d
      ? [
          { label: 'موبایل', value: d.customer.phone ?? '—', ltr: true },
          { label: 'سطح احراز', value: levelName(DEFAULT_LEVELS, d.customer.level ?? 0) },
          { label: 'تیکت‌ها', value: `${faDigits(d.customer.tickets)} تیکت` },
        ]
      : [],
    order: d?.order
      ? { ref: String(d.order.number), rows: `${faDigits(d.order.lines.length)} ردیف`, status: orderChip(d.order.lines), line: line ? `ردیف ${faDigits(line.lineNo)}: ${line.statusFa}${line.assignee ? `، ${line.assignee}` : ''}` : (d.order.events.at(-1)?.titleFa ?? '') }
      : null,
  } as unknown as Fixture
}

const { data: fx, state: screen, retry } = useScreen<Fixture>('s5-admin-tickets', { load, isEmpty: (d) => !d.tickets.length && !d.ticket && !d.tabsTop.some((x) => x.count) })
const live = !fixturesOn
// QA-04: live messages may carry the customer's screenshot (the board's sample has none).
type Message = NonNullable<Fixture['ticket']>['thread'][number] & { attachment?: { id: string; fileName: string } | null }
const thread = computed(() => (fx.value?.ticket?.thread ?? []) as Message[])
watch(tab, () => live && void retry())
watch(() => [route.query.ticket, route.query.customer], () => live && void retry())

const query = ref('')
const assignee = ref(fx.value?.ticket?.assignee ?? '')
const mode = ref(fx.value?.mode ?? 'reply')
const reply = ref(fx.value?.ticket?.reply ?? '')
watch(fx, (f) => {
  if (live) assignee.value = f?.ticket?.assignee ?? ''
})
// Mobile board is the open ticket; the back button shows the list.
const listOpen = ref(false)
const sending = ref(false)
const closing = ref(false)

function clearFilters() {
  query.value = ''
  if (customer.value) void router.replace({ query: {} })
}
const tickets = computed(() =>
  (fx.value?.tickets ?? []).filter((t) => t.subject.includes(query.value.trim()) && (!customer.value || samePhone(t.phone, customer.value))),
)
const noteAuthor = computed(() => (isDesktop.value ? fx.value?.desktop.noteAuthor : fx.value?.mobile.noteAuthor))
const fieldLabel = computed(() => (mode.value === 'note' ? fx.value!.modes[1].label : 'پاسخ به مشتری'))
const orderTo = computed(() => `/admin/orders/${fx.value?.ticket?.orderRef}`)
const ticketId = () => (fx.value?.ticket as { id?: string } | null)?.id ?? ''

async function act(run: () => Promise<unknown>, busy: typeof sending, done?: string) {
  if (busy.value) return
  busy.value = true
  try {
    await run()
    if (done) toast(done)
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    busy.value = false
  }
}
function send() {
  if (!live) return notConnected('TicketsPage:send')
  const text = reply.value.trim()
  if (!text) return
  void act(async () => {
    const r = await adminReply(ticketId(), text, mode.value === 'note')
    reply.value = ''
    if (mode.value !== 'note' && r.notified === 'none') toast('پاسخ ثبت شد، ولی این مهمان موبایل ندارد و خبردار نمی‌شود؛ از راه نشانی او تماس بگیرید.', 'err')
  }, sending, mode.value === 'note' ? 'یادداشت ثبت شد.' : 'پاسخ فرستاده شد.')
}
function closeTicket() {
  if (!live) return notConnected('TicketsPage:closeTicket')
  void act(() => adminPatch(ticketId(), { status: 'RESOLVED' }), closing, 'تیکت بسته شد.')
}
/** Mobile «اقدام‌های بیشتر»: escalate to a lead (the desktop board has no such action). */
function more() {
  if (!live) return notConnected('TicketsPage:اقدام‌های بیشتر')
  void act(() => adminPatch(ticketId(), { status: 'ESCALATED' }), closing, 'تیکت ارجاع شد.')
}
// The trigger's accessible name carries its visible text («مسئول: …», WCAG 2.5.3).
const assigneeName = computed(() => fx.value?.assignees.find((a) => a.value === assignee.value)?.label ?? 'مسئول تیکت')
function assign(v: string) {
  assignee.value = v
  if (live) void act(() => adminAssign(ticketId(), v || null), closing, 'مسئول تیکت عوض شد.')
}</script>

<template>
  <main v-if="fx && screen !== 'empty'" class="adm-page">
    <ContextFilter v-if="customer" text="تیکت‌های مشتری" :value="customer" />
    <div v-if="isDesktop" class="tk-head">
      <h1 class="tk-h1">{{ fx.title }}</h1>
      <Tabs v-model:active="tab" :items="fx.tabsTop" />
    </div>
    <h1 v-else class="bx-sr">{{ fx.title }}</h1>

    <!-- Desktop: list, conversation, info -->
    <div v-if="isDesktop" class="tk-grid">
      <section class="tk-list" :aria-label="fx.title">
        <FilterBar v-model:query="query" :search="fx.searchPlaceholder" :chips="[]" />
        <TicketItem v-for="t in tickets" :key="t.id ?? t.subject" :subject="t.subject" :order-ref="t.orderRef" :row-ref="t.rowRef" :status="t.status" :updated="t.updated" :unread="t.unread" :to="t.to" />
        <NoResults v-if="!tickets.length" @clear="clearFilters" />
      </section>

      <section v-if="fx.ticket" class="tk-conv" :aria-label="fx.ticket.subject">
        <header class="tk-conv-head">
          <div class="tk-title tk-title--full">
            <b class="tk-subject">{{ fx.ticket.subject }}</b>
            <span class="tk-sub">{{ fx.ticket.customer }}<template v-if="fx.ticket.orderRef">، سفارش <bdi class="bx-id">#{{ fx.ticket.orderRef }}</bdi></template></span>
          </div>
          <Select :value="assignee" size="sm" :options="fx.assignees" :aria-label="assigneeName" @update:value="assign" />
          <Button variant="ghost" size="sm" icon="check-circle" :loading="closing" @click="closeTicket">بستن تیکت</Button>
        </header>
        <div class="tk-thread">
          <template v-for="(m, i) in thread" :key="i">
            <div v-if="m.kind === 'note'" class="tk-note"><b>{{ m.author ?? noteAuthor }}</b>{{ m.text }}</div>
            <ChatBubble v-else :sender="m.sender" :name="m.name" :time="m.time"><template v-if="m.attachment"><a class="tk-file" :href="`/api/support/attachments/${m.attachment.id}`" download>{{ m.text }}</a></template><template v-else>{{ m.text }}</template></ChatBubble>
          </template>
        </div>
        <div class="tk-compose">
          <div class="tk-tools">
            <SegmentedControl v-model:value="mode" size="sm" :options="fx.modes" />
            <span class="tk-hint">متن‌های آماده:</span>
            <button v-for="c in fx.canned" :key="c.title" type="button" class="tk-canned" @click="reply = c.text">{{ c.title }}</button>
          </div>
          <TextField v-model:value="reply" :label="fieldLabel" multiline :rows="3" />
          <div class="tk-send">
            <span class="tk-hint tk-grow">{{ live ? '' : 'تیکت پیوست ندارد. ' }}پاسخ با پیامک هم به مشتری خبر داده می‌شود.</span>
            <Button variant="primary" size="sm" icon="send" :loading="sending" @click="send">ارسال پاسخ</Button>
          </div>
        </div>
      </section>

      <aside v-if="fx.ticket" class="tk-info" aria-label="اطلاعات تیکت">
        <b class="tk-info-h">مشتری</b>
        <KeyValueList @copy="copied" :items="fx.cust" />
        <b v-if="fx.order" class="tk-info-h tk-info-h2">سفارش مرتبط</b>
        <RouterLink v-if="fx.order" class="tk-order" :to="orderTo">
          <b><bdi class="bx-id">#{{ fx.order.ref }}</bdi>، {{ fx.order.rows }}</b>
          <FulfillmentChip v-if="fx.order.status" :status="fx.order.status" size="sm" />
          <span class="tk-hint">{{ fx.order.line }}</span>
        </RouterLink>
      </aside>
    </div>

    <!-- Mobile: list -->
    <template v-else-if="listOpen || !fx.ticket">
      <Tabs v-model:active="tab" :items="fx.tabsTop" />
      <FilterBar v-model:query="query" :search="fx.searchPlaceholder" :chips="[]" />
      <div v-for="t in tickets" :key="t.id ?? t.subject" @click="listOpen = false">
        <TicketItem :subject="t.subject" :order-ref="t.orderRef" :row-ref="t.rowRef" :status="t.status" :updated="t.updated" :unread="t.unread" :to="t.to" />
      </div>
      <NoResults v-if="!tickets.length" @clear="clearFilters" />
    </template>

    <!-- Mobile: open ticket -->
    <template v-else>
      <div class="tk-m-head">
        <IconButton icon="chevron-right" label="بازگشت به فهرست تیکت‌ها" variant="ghost" @click="listOpen = true" />
        <div class="tk-title">
          <b class="tk-subject tk-ellipsis">{{ fx.ticket.subject }}</b>
          <span class="tk-sub">{{ fx.ticket.customer }}<template v-if="fx.ticket.orderRef">، <RouterLink class="tk-link" :to="orderTo"><bdi class="bx-id">#{{ fx.ticket.orderRef }}</bdi></RouterLink></template></span>
        </div>
        <IconButton @click="more" icon="dots" label="اقدام‌های بیشتر" variant="ghost" />
      </div>
      <div class="tk-m-status">
        <StatusChip :tone="fx.ticket.status.tone" size="sm">{{ fx.ticket.status.label }}</StatusChip>
        <div class="tk-grow"></div>
        <Select :value="assignee" size="sm" :options="fx.assignees" :aria-label="assigneeName" @update:value="assign" />
      </div>

      <div class="tk-m-thread">
        <template v-for="(m, i) in thread" :key="i">
          <div v-if="m.kind === 'note'" class="tk-note"><b>{{ m.author ?? noteAuthor }}</b>{{ m.text }}</div>
          <ChatBubble v-else :sender="m.sender" :name="m.name" :time="m.time"><template v-if="m.attachment"><a class="tk-file" :href="`/api/support/attachments/${m.attachment.id}`" download>{{ m.text }}</a></template><template v-else>{{ m.text }}</template></ChatBubble>
        </template>
      </div>

      <section class="tk-m-compose" :aria-label="fieldLabel">
        <SegmentedControl v-model:value="mode" size="sm" :options="fx.modes" />
        <div class="tk-m-canned" tabindex="0" role="region" aria-label="متن‌های آماده">
          <button v-for="c in fx.canned" :key="c.title" type="button" class="tk-canned" @click="reply = c.text">{{ c.title }}</button>
        </div>
        <TextField v-model:value="reply" :label="fieldLabel" multiline :rows="3" />
        <div class="tk-send">
          <div class="tk-grow"></div>
          <Button variant="primary" icon="send" :loading="sending" @click="send">ارسال پاسخ</Button>
        </div>
      </section>
      <span class="tk-foot">متن‌های آماده را در «متن‌ها و پیامک‌ها» اضافه یا ویرایش کنید.</span>
    </template>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.tk-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.tk-h1 {
  margin: 0;
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.tk-grid {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr) 260px;
  gap: 14px;
  align-items: stretch;
}
.tk-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tk-conv {
  display: flex;
  flex-direction: column;
  min-height: 720px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
  overflow: hidden;
}
.tk-conv-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
}
.tk-title {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
/* The subject takes the whole first line; the assignee and «بستن تیکت» share the next one. */
.tk-title--full {
  flex: 1 0 100%;
}
.tk-conv-head > :nth-child(2) {
  flex: 1 1 0;
  min-width: 0;
}
.tk-subject {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.tk-ellipsis {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tk-sub {
  font-size: 12px;
  color: var(--fg-3);
}
.tk-link {
  color: var(--brand-fg);
  text-decoration: none;
}
.tk-file {
  color: inherit;
  text-decoration: underline;
}
.tk-thread {
  flex-grow: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
  background: var(--bg);
}
.tk-note {
  align-self: stretch;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--warn-soft);
  font-size: 12.5px;
  line-height: 20px;
  color: var(--fg-2);
}
.tk-note b {
  color: var(--fg);
}
.tk-compose {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 16px;
  border-top: 1px solid var(--line);
}
.tk-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.tk-hint {
  font-size: 11.5px;
  color: var(--fg-3);
}
.tk-grow {
  flex-grow: 1;
}
.tk-canned {
  flex: none;
  height: 40px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  background: var(--surface);
  color: var(--fg-2);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.tk-send {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tk-info {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
  align-self: start;
}
.tk-info-h {
  font-size: 14px;
  font-weight: 800;
}
.tk-info-h2 {
  margin-top: 4px;
}
.tk-order {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--line-strong);
  color: var(--fg);
  text-decoration: none;
}
.tk-order b {
  font-size: 13px;
  font-weight: 800;
}
.tk-m-head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tk-m-status {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tk-m-thread {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.tk-m-compose {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.tk-m-canned {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 2px;
}
.tk-foot {
  font-size: 11.5px;
  line-height: 18px;
  color: var(--fg-3);
  text-align: center;
}
@media (min-width: 1200px) {
  .tk-canned {
    height: 32px;
    padding: 0 12px;
  }
}
</style>
