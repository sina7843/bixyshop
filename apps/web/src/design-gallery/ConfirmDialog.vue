<script setup lang="ts">
// Gallery for ConfirmDialog (DS-12; no preview.html in the handoff yet). Pick a variant: the dialog opens over the page.
import { ref } from 'vue'
import Button from '@/ds/Button.vue'
import ConfirmDialog from '@/ds/ConfirmDialog.vue'
import { formatToman } from '@/lib/format'

const open = ref<'refund' | 'reject' | 'delete' | null>('refund')
const last = ref('')
const done = (r?: string) => ((last.value = r ? `تأیید شد، علت: ${r}` : 'تأیید شد'), (open.value = null))
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: DS-12 -->
  <div class="bx-root pv" dir="rtl">
    <div class="row">
      <Button variant="danger" @click="open = 'refund'">برگشت وجه این ردیف</Button>
      <Button @click="open = 'reject'">رد برگشت وجه</Button>
      <Button variant="danger" @click="open = 'delete'">حذف بنر</Button>
    </div>
    <p v-if="last" role="status">{{ last }}</p>
    <ConfirmDialog v-if="open === 'refund'" title="برگشت وجه این ردیف؟" confirm-label="برگشت وجه" danger @cancel="open = null" @confirm="done">
      مبلغ {{ formatToman(620290) }} تومان به کیف پول مشتری برمی‌گردد. این کار برگشت‌پذیر نیست.
    </ConfirmDialog>
    <ConfirmDialog v-if="open === 'reject'" title="رد برگشت وجه؟" confirm-label="رد درخواست" require-reason @cancel="open = null" @confirm="done">
      علت رد را بنویسید.
    </ConfirmDialog>
    <ConfirmDialog v-if="open === 'delete'" title="حذف شود؟" confirm-label="حذف" danger @cancel="open = null" @confirm="done">
      «پیشنهاد ویژه» حذف می‌شود و برنمی‌گردد.
    </ConfirmDialog>
  </div>
</template>
