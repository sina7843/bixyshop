<script setup lang="ts">
// Legal and help placeholders (/legal/terms|privacy|refund|delivery, /help), DECISIONS item 7.
// No legal text is invented here: each page only says its text awaits approval. Not designed yet
// (built from DS components); replace with the approved texts and the design when both exist.
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Button, StatusChip } from '@/ds'
import { useShell } from '@/lib/shell'

useShell({ tab: false, footer: 'both' })

const titles: Record<string, string> = {
  terms: 'قوانین و مقررات',
  privacy: 'حریم خصوصی',
  refund: 'بازگشت وجه',
  delivery: 'تحویل سفارش',
  help: 'راهنما و پرسش‌های پرتکرار',
}
const route = useRoute()
const title = computed(() => titles[String(route.params.doc ?? 'help')] ?? titles.help)
</script>

<template>
  <main class="draft">
    <StatusChip tone="warn" icon="clock">پیش‌نویس، در انتظار تأیید</StatusChip>
    <h1 class="draft__title">{{ title }}</h1>
    <p class="draft__text">متن این صفحه هنوز تأیید نشده است و پس از تأیید منتشر می‌شود. تا آن زمان برای هر پرسش با پشتیبانی در تماس باشید.</p>
    <Button variant="secondary" icon="chat" to="/contact">تماس با پشتیبانی</Button>
  </main>
</template>

<style scoped>
.draft { width: 100%; max-width: 720px; margin: 0 auto; box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-4); padding: var(--space-8) var(--space-4); }
.draft__title { margin: 0; font-size: 24px; line-height: 36px; font-weight: 900; }
.draft__text { margin: 0; font-size: 15px; line-height: 28px; color: var(--fg-2); }
</style>
