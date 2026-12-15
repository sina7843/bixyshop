<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import ContextFilter from '@/components/ContextFilter.vue'
import { samePhone } from '@/lib/format'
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
import { useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { copied, notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-tickets').default>('s5-admin-tickets')

const tab = ref(fx.value?.tabActive ?? 0)
const query = ref('')
const assignee = ref(fx.value?.ticket.assignee ?? '')
const mode = ref(fx.value?.mode ?? 'reply')
const reply = ref(fx.value?.ticket.reply ?? '')
// Mobile board is the open ticket; the back button shows the list.
const listOpen = ref(false)
const sending = ref(false)
const closing = ref(false)

// C2: «پیام به مشتری» opens the list for one customer (?customer=<phone>).
const route = useRoute()
const router = useRouter()
function clearFilters() {
  query.value = ''
  if (customer.value) void router.replace({ query: {} })
}
const customer = computed(() => (typeof route.query.customer === 'string' ? route.query.customer : ''))
const tickets = computed(() =>
  (fx.value?.tickets ?? []).filter((t) => t.subject.includes(query.value.trim()) && (!customer.value || samePhone(t.phone, customer.value))),
)
const noteAuthor = computed(() => (isDesktop.value ? fx.value?.desktop.noteAuthor : fx.value?.mobile.noteAuthor))
const fieldLabel = computed(() => (mode.value === 'note' ? fx.value!.modes[1].label : 'پاسخ به مشتری'))
const orderTo = computed(() => `/admin/orders/${fx.value?.ticket.orderRef}`)

function send() {
  // API: POST /admin/tickets/:id/messages (reply or internal note, by `mode`)
  notConnected('TicketsPage:send')
}
function closeTicket() {
  // API: POST /admin/tickets/:id/close
  notConnected('TicketsPage:closeTicket')
}
</script>

<template>
  <main v-if="fx" class="adm-page">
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
        <TicketItem v-for="t in tickets" :key="t.subject" :subject="t.subject" :order-ref="t.orderRef" :row-ref="t.rowRef" :status="t.status" :updated="t.updated" :unread="t.unread" />
        <NoResults v-if="!tickets.length" @clear="clearFilters" />
      </section>

      <section class="tk-conv" :aria-label="fx.ticket.subject">
        <header class="tk-conv-head">
          <div class="tk-title">
            <b class="tk-subject">{{ fx.ticket.subject }}</b>
            <span class="tk-sub">{{ fx.ticket.customer }}، سفارش <bdi class="bx-id">#{{ fx.ticket.orderRef }}</bdi></span>
          </div>
          <Select v-model:value="assignee" size="sm" :options="fx.assignees" aria-label="مسئول تیکت" />
          <Button variant="ghost" size="sm" icon="check-circle" :loading="closing" @click="closeTicket">بستن تیکت</Button>
        </header>
        <div class="tk-thread">
          <ChatBubble sender="system">{{ fx.ticket.created }}</ChatBubble>
          <ChatBubble sender="agent" :name="fx.ticket.message.name" :time="fx.ticket.message.time">{{ fx.ticket.message.text }}</ChatBubble>
          <div class="tk-note"><b>{{ noteAuthor }}</b>{{ fx.ticket.note.text }}</div>
        </div>
        <div class="tk-compose">
          <div class="tk-tools">
            <SegmentedControl v-model:value="mode" size="sm" :options="fx.modes" />
            <span class="tk-hint">متن‌های آماده:</span>
            <button v-for="c in fx.canned" :key="c" type="button" class="tk-canned" @click="reply = c">{{ c }}</button>
          </div>
          <TextField v-model:value="reply" :label="fieldLabel" multiline :rows="3" />
          <div class="tk-send">
            <span class="tk-hint tk-grow">تیکت پیوست ندارد. پاسخ با پیامک هم به مشتری خبر داده می‌شود.</span>
            <Button variant="primary" size="sm" icon="send" :loading="sending" @click="send">ارسال پاسخ</Button>
          </div>
        </div>
      </section>

      <aside class="tk-info" aria-label="اطلاعات تیکت">
        <b class="tk-info-h">مشتری</b>
        <KeyValueList @copy="copied" :items="fx.cust" />
        <b class="tk-info-h tk-info-h2">سفارش مرتبط</b>
        <RouterLink class="tk-order" :to="orderTo">
          <b><bdi class="bx-id">#{{ fx.order.ref }}</bdi>، {{ fx.order.rows }}</b>
          <FulfillmentChip :status="fx.order.status" size="sm" />
          <span class="tk-hint">{{ fx.order.line }}</span>
        </RouterLink>
      </aside>
    </div>

    <!-- Mobile: list -->
    <template v-else-if="listOpen">
      <Tabs v-model:active="tab" :items="fx.tabsTop" />
      <FilterBar v-model:query="query" :search="fx.searchPlaceholder" :chips="[]" />
      <div v-for="t in tickets" :key="t.subject" @click="listOpen = false">
        <TicketItem :subject="t.subject" :order-ref="t.orderRef" :row-ref="t.rowRef" :status="t.status" :updated="t.updated" :unread="t.unread" />
      </div>
      <NoResults v-if="!tickets.length" @clear="clearFilters" />
    </template>

    <!-- Mobile: open ticket -->
    <template v-else>
      <div class="tk-m-head">
        <IconButton icon="chevron-right" label="بازگشت به فهرست تیکت‌ها" variant="ghost" @click="listOpen = true" />
        <div class="tk-title">
          <b class="tk-subject tk-ellipsis">{{ fx.ticket.subject }}</b>
          <span class="tk-sub">{{ fx.ticket.customer }}، <RouterLink class="tk-link" :to="orderTo"><bdi class="bx-id">#{{ fx.ticket.orderRef }}</bdi></RouterLink></span>
        </div>
        <IconButton @click="notConnected('TicketsPage:اقدام‌های بیشتر')" icon="dots" label="اقدام‌های بیشتر" variant="ghost" />
      </div>
      <div class="tk-m-status">
        <StatusChip :tone="fx.ticket.status.tone" size="sm">{{ fx.ticket.status.label }}</StatusChip>
        <div class="tk-grow"></div>
        <Select v-model:value="assignee" size="sm" :options="fx.assignees" aria-label="مسئول تیکت" />
      </div>

      <div class="tk-m-thread">
        <ChatBubble sender="system">{{ fx.ticket.created }}</ChatBubble>
        <ChatBubble sender="agent" :name="fx.ticket.message.name" :time="fx.ticket.message.time">{{ fx.ticket.message.text }}</ChatBubble>
        <div class="tk-note"><b>{{ noteAuthor }}</b>{{ fx.ticket.note.text }}</div>
      </div>

      <section class="tk-m-compose" :aria-label="fieldLabel">
        <SegmentedControl v-model:value="mode" size="sm" :options="fx.modes" />
        <div class="tk-m-canned" tabindex="0" role="region" aria-label="متن‌های آماده">
          <button v-for="c in fx.canned" :key="c" type="button" class="tk-canned" @click="reply = c">{{ c }}</button>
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
