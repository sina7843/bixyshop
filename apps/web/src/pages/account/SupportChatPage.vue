<script setup lang="ts">
import { nextTick, ref } from 'vue'
import PageState from '@/components/PageState.vue'
import { ChatBubble, ChatComposer, IconButton, StatusChip } from '@/ds'
import { useScreen } from '@/fixtures'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s4-account-support-chat').default>('s4-account-support-chat')

// Mobile board: full screen, own header with a back button, no TabBar. Desktop has no board: the chat sits in the panel chrome.
useShell(() => ({ chrome: isDesktop.value, header: isDesktop.value, tab: false }))

const back = { name: 'account-support' }
const note = 'تیکت پیوست ندارد؛ مشکل را در پیام بنویسید.'

const draft = ref('')
const sending = ref(false)

function send(text: string) {
  // API: POST /account/tickets/:ticketId/messages { text }; the new bubble comes from the response.
  // The composer clears itself on send; keep the text until the server has it.
  nextTick(() => (draft.value = text))
  notConnected('SupportChatPage:send')
}
</script>

<template>
  <template v-if="fx">
    <header v-if="!isDesktop" class="chat__head">
      <IconButton icon="chevron-right" label="بازگشت" variant="ghost" :to="back" />
      <div class="chat__title">
        <b>{{ fx.subject }}</b>
        <span>سفارش <bdi class="bx-id">{{ fx.orderNo }}</bdi>، ردیف <bdi class="bx-id">{{ fx.rowNo }}</bdi></span>
      </div>
      <StatusChip :tone="fx.status.tone" size="sm">{{ fx.status.label }}</StatusChip>
    </header>
    <main class="acct-page chat">
      <h1 class="bx-sr">گفت‌وگو با پشتیبانی</h1>
      <div v-if="isDesktop" class="chat__head">
        <IconButton icon="chevron-right" label="بازگشت" variant="ghost" :to="back" />
        <div class="chat__title">
          <b>{{ fx.subject }}</b>
          <span>سفارش <bdi class="bx-id">{{ fx.orderNo }}</bdi>، ردیف <bdi class="bx-id">{{ fx.rowNo }}</bdi></span>
        </div>
        <StatusChip :tone="fx.status.tone" size="sm">{{ fx.status.label }}</StatusChip>
      </div>
      <ChatBubble v-for="(m, i) in fx.messages" :key="i" :sender="m.sender" :name="'name' in m ? m.name : undefined" :time="'time' in m ? m.time : undefined">{{ m.text }}</ChatBubble>
      <div v-if="isDesktop" class="chat__composer">
        <ChatComposer v-model:value="draft" :note="note" :aria-busy="sending" @send="send" />
      </div>
    </main>
    <Teleport v-if="!isDesktop" defer to="#bx-bottom-slot">
      <div class="chat__composer">
        <ChatComposer v-model:value="draft" :note="note" :aria-busy="sending" @send="send" />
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
