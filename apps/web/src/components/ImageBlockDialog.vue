<script setup lang="ts">
// D26: «تصویر» of the blog editor toolbar. Modal from 768px, BottomSheet below (as ConfirmDialog). Checks the file
// (jpg, png or webp, up to 2 MB) and the required alt text here; the server checks them again on upload.
import { ref, useTemplateRef } from 'vue'
import { BottomSheet, Button, Icon, Modal, TextField } from '@/ds'
import { isTablet } from '@/lib/viewport'

export interface ImageBlock {
  file: File
  alt: string
  caption: string
}

const emit = defineEmits<{ add: [block: ImageBlock]; close: [] }>()

const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 2 * 1024 * 1024

const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const file = ref<File | null>(null)
const fileError = ref('')
const alt = ref('')
const altError = ref('')
const caption = ref('')

function onFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0] ?? null
  file.value = null
  fileError.value = !f
    ? ''
    : !TYPES.includes(f.type)
      ? 'فقط تصویر jpg، png یا webp.'
      : f.size > MAX_BYTES
        ? 'حجم تصویر بیشتر از ۲ مگابایت است.'
        : ''
  if (f && !fileError.value) file.value = f
}

function submit() {
  if (!file.value && !fileError.value) fileError.value = 'تصویر را انتخاب کنید.'
  altError.value = alt.value.trim() ? '' : 'متن جایگزین را بنویسید.'
  if (!file.value || altError.value) return
  emit('add', { file: file.value, alt: alt.value.trim(), caption: caption.value.trim() })
}
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: D26 -->
  <div :class="['bx-scrim', 'ibd', { 'ibd--sheet': !isTablet }]" @click.self="emit('close')">
    <component :is="isTablet ? Modal : BottomSheet" title="افزودن تصویر" v-bind="isTablet ? { width: 480 } : {}" @close="emit('close')">
      <form class="ibd__form" novalidate @submit.prevent="submit">
        <div class="ibd__upload">
          <span id="ibd-file-label" class="ibd__label">تصویر</span>
          <input ref="fileInput" class="bx-sr" type="file" tabindex="-1" aria-hidden="true" accept="image/jpeg,image/png,image/webp" @change="onFile" />
          <button type="button" class="ibd__drop" aria-labelledby="ibd-file-label" aria-describedby="ibd-file-hint" @click="fileInput?.click()">
            <Icon name="upload" :size="22" />
            <span class="ibd__drop-act">انتخاب تصویر</span>
            <span id="ibd-file-hint" class="ibd__hint" :dir="file ? 'auto' : undefined">{{ file?.name || 'jpg، png یا webp، تا ۲ مگابایت' }}</span>
          </button>
          <span v-if="fileError" class="ibd__err" role="alert">{{ fileError }}</span>
        </div>
        <TextField v-model:value="alt" label="متن جایگزین" required help="برای گوگل و کسی که تصویر را نمی‌بیند." :error="altError || undefined" />
        <TextField v-model:value="caption" label="زیرنویس" placeholder="اختیاری" />
      </form>
      <template #actions>
        <div class="ibd__actions">
          <Button variant="primary" :block="!isTablet" icon="image" @click="submit">افزودن تصویر</Button>
          <Button variant="ghost" :block="!isTablet" @click="emit('close')">انصراف</Button>
        </div>
      </template>
    </component>
  </div>
</template>

<style scoped>
.ibd { position: fixed; inset: 0; z-index: 60; }
.ibd--sheet { flex-direction: column; justify-content: flex-end; align-items: stretch; padding: 0; }
.ibd__form { display: flex; flex-direction: column; gap: var(--space-3); }
.ibd__upload { display: flex; flex-direction: column; gap: 6px; }
.ibd__label { font-size: 13px; line-height: 20px; font-weight: 700; }
.ibd__drop {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 20px;
  border: 1.5px dashed var(--line-strong);
  border-radius: 14px;
  background: var(--surface-2);
  color: var(--fg-2);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.ibd__drop-act { font-weight: 700; color: var(--brand-fg); }
.ibd__hint { font-size: 12px; color: var(--fg-3); }
.ibd__err { font-size: 12px; line-height: 20px; color: var(--err); }
.ibd__actions { display: flex; flex-wrap: wrap; gap: var(--space-2); width: 100%; }
.ibd--sheet .ibd__actions { flex-direction: column; align-items: stretch; }
</style>
