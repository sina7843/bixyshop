<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { ChatBubble, ChatComposer, IconButton, StatusChip } from '@/ds'
import { fixturesOn, useScreen } from '@/fixtures'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { notConnected, toast } from '@/lib/toast'
import { errorMessage } from '@/lib/api'
import { faWhen } from '@/lib/orders'
import { bubbles, myTicket, statusTone, ticketAttach, ticketReply } from '@/lib/support'

type Fixture = typeof import('@/fixtures/screens/s4-account-support-chat').default
type Bubble = Fixture['messages'][number] & { attachment?: { id: string; fileName: string } | null }
const route = useRoute()
const ticketId = computed(() => String(route.params.ticketId ?? ''))

// BIXY-06 loader: the customer's own ticket with its customer-visible messages (internal notes never arrive).
async function load(): Promise<Fixture> {
  const { ticket: t } = await myTicket(ticketId.value)
  return {
    subject: t.subject,
    orderNo: t.orderRef ? `#${t.orderRef}` : '',
    rowNo: t.rowRef ?? '',
    status: { tone: statusTone(t.status), label: t.statusFa },
    messages: [{ sender: 'system', text: `تیکت ${t.number} ساخته شد، ${faWhen(t.createdAt)}` }, ...bubbles(t.messages)],
    canReply: t.canReply,
    expected: t.expectedReplyBy ? `پاسخ تا ${faWhen(t.expectedReplyBy)}` : '',
  } as unknown as Fixture
}
const { data: fx, state: screen, retry } = useScreen<Fixture>('s4-account-support-chat', { load })
const live = computed(() => fx.value as (Fixture & { canReply?: boolean; expected?: string }) | null)

// Mobile board: full screen, own header with a back button, no TabBar. Desktop has no board: the chat sits in the panel chrome.
useShell(() => ({ chrome: isDesktop.value, header: isDesktop.value, tab: false }))

const back = { name: 'account-support' }
// Design copy (business rules §10) until PRD-01; with the real API the PRD §8.1 screenshot upload is offered.
const note = computed(() => (fixturesOn ? 'تیکت پیوست ندارد؛ مشکل را در پیام بنویسید.' : [live.value?.expected, 'تصویر PNG، JPEG یا WebP تا ۱ مگابایت می‌توانید پیوست کنید. رمز، کد ملی یا شماره کارت نفرستید.'].filter(Boolean).join(' ')))

const draft = ref('')
const sending = ref(false)

async function send(text: string) {
  // The composer keeps the text until the server has it.
  nextTick(() => (draft.value = text))
  if (fixturesOn) return notConnected('SupportChatPage:send')
  if (sending.value) return
  sending.value = true
  try {
    await ticketReply(ticketId.value, text)
    draft.value = ''
    await retry()
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    sending.value = false
  }
}

async function attach(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || sending.value) return
  sending.value = true
  try {
    await ticketAttach(ticketId.value, file)
    await retry()
  } catch (err) {
    toast(errorMessage(err), 'err')
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <template v-if="fx">
    <header v-if="!isDesktop" class="chat__head">
      <IconButton icon="chevron-right" label="بازگشت" variant="ghost" :to="back" />
      <div class="chat__title">
        <b>{{ fx.subject }}</b>
        <span v-if="fx.orderNo">سفارش <bdi class="bx-id">{{ fx.orderNo }}</bdi><template v-if="fx.rowNo">، ردیف <bdi class="bx-id">{{ fx.rowNo }}</bdi></template></span>
      </div>
      <StatusChip :tone="fx.status.tone" size="sm">{{ fx.status.label }}</StatusChip>
    </header>
    <main class="acct-page chat">
      <h1 class="bx-sr">گفت‌وگو با پشتیبانی</h1>
      <div v-if="isDesktop" class="chat__head">
        <IconButton icon="chevron-right" label="بازگشت" variant="ghost" :to="back" />
        <div class="chat__title">
          <b>{{ fx.subject }}</b>
          <span v-if="fx.orderNo">سفارش <bdi class="bx-id">{{ fx.orderNo }}</bdi><template v-if="fx.rowNo">، ردیف <bdi class="bx-id">{{ fx.rowNo }}</bdi></template></span>
        </div>
        <StatusChip :tone="fx.status.tone" size="sm">{{ fx.status.label }}</StatusChip>
      </div>
      <ChatBubble v-for="(m, i) in fx.messages as Bubble[]" :key="i" :sender="m.sender" :name="'name' in m ? m.name : undefined" :time="'time' in m ? m.time : undefined"
        ><a v-if="m.attachment" class="chat__file" :href="`/api/support/attachments/${m.attachment.id}`" download>{{ m.text }}</a><template v-else>{{ m.text }}</template></ChatBubble
      >
      <div v-if="isDesktop" class="chat__composer">
        <ChatComposer v-if="live?.canReply !== false" v-model:value="draft" :note="note" :aria-busy="sending" @send="send">
          <template v-if="!fixturesOn" #note>{{ note }} <label class="chat__attach">افزودن تصویر<input type="file" accept="image/png,image/jpeg,image/webp" class="bx-sr" @change="attach" /></label></template>
        </ChatComposer>
        <p v-else class="chat__closed">این تیکت بسته شده است. برای ادامه، تیکت تازه بزنید.</p>
      </div>
    </main>
    <Teleport v-if="!isDesktop" defer to="#bx-bottom-slot">
      <div class="chat__composer">
        <ChatComposer v-if="live?.canReply !== false" v-model:value="draft" :note="note" :aria-busy="sending" @send="send">
          <template v-if="!fixturesOn" #note>{{ note }} <label class="chat__attach">افزودن تصویر<input type="file" accept="image/png,image/jpeg,image/webp" class="bx-sr" @change="attach" /></label></template>
        </ChatComposer>
        <p v-else class="chat__closed">این تیکت بسته شده است. برای ادامه، تیکت تازه بزنید.</p>
      </div>
    </Teleport>
  </template>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.chat__head {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 8px;
  /* The source says min-height 64px, but the approved reference renders this bar 80px + border (back link's line box). */
  min-height: 81px;
  box-sizing: border-box;
  padding: 8px 12px;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
}
.chat__title {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.chat__title b {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chat__title span {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}
.chat {
  gap: 12px;
  padding: 16px;
}
.chat__composer {
  padding: 12px 12px calc(12px + env(safe-area-inset-bottom));
  background: var(--surface);
  border-top: 1px solid var(--line);
}
.chat__attach {
  color: var(--brand-fg);
  font-weight: 700;
  cursor: pointer;
  text-decoration: underline;
}
.chat__attach:focus-within {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
.chat__file {
  color: inherit;
  text-decoration: underline;
}
.chat__closed {
  margin: 0;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}

@media (min-width: 1200px) {
  .chat {
    padding: 0;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 24px;
    overflow: hidden;
  }
  .chat__head {
    position: static;
  }
  .chat :deep(.bx-bubble) {
    margin-inline: 16px;
  }
}
</style>
