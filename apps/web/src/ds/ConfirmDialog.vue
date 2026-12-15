<script setup lang="ts">
// DS-12 ConfirmDialog: the confirm step for irreversible or money actions. Modal on desktop, BottomSheet below
// 768px. Open while mounted (pages render it with v-if). First focus on «انصراف»; Esc, the scrim and «انصراف» cancel.
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import BottomSheet from './BottomSheet.vue'
import Button from './Button.vue'
import Modal from './Modal.vue'
import Select from './Select.vue'
import TextField from './TextField.vue'
import { isTablet } from '@/lib/viewport'

const props = defineProps<{
  title: string
  confirmLabel: string
  /** red confirm: delete, block, refund */
  danger?: boolean
  /** a reason field (Select when reasonOptions is set, else TextField); confirm stays disabled until it is filled */
  requireReason?: boolean
  reasonOptions?: string[]
  /** label of the reason field (default «علت»); e.g. «همکار» when the choice is a colleague (D14) */
  reasonLabel?: string
}>()
const emit = defineEmits<{ confirm: [reason?: string]; cancel: [] }>()

const reason = ref('')
const ready = computed(() => !props.requireReason || !!reason.value.trim())
const label = computed(() => props.reasonLabel ?? 'علت')
const missing = computed(() => (props.reasonLabel ? `${props.reasonLabel} را انتخاب کنید.` : 'علت را بنویسید.'))
const actions = useTemplateRef<HTMLElement>('actions')

// After Modal/BottomSheet mounted (they remember the opener and give focus back on close).
onMounted(() => {
  actions.value?.querySelector<HTMLElement>('[data-cancel]')?.focus()
  window.addEventListener('keydown', onEscape, true)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onEscape, true))
// Esc cancels only this dialog, not a sheet or modal under it (their listeners sit on document); an open Select keeps it.
function onEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape' || document.activeElement?.closest('.bx-select.is-open')) return
  e.stopImmediatePropagation()
  emit('cancel')
}

function confirm() {
  if (ready.value) emit('confirm', props.requireReason ? reason.value.trim() : undefined)
}
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: DS-12 -->
  <div :class="['bx-scrim', 'bx-confirm', { 'bx-confirm--sheet': !isTablet }]" @click.self="emit('cancel')">
    <component :is="isTablet ? Modal : BottomSheet" :title="title" v-bind="isTablet ? { width: 440 } : {}" @close="emit('cancel')">
      <p class="bx-confirm__body"><slot :reason="reason" /></p>
      <template v-if="requireReason">
        <Select v-if="reasonOptions?.length" v-model:value="reason" :label="label" :options="reasonOptions" placeholder="انتخاب کنید" />
        <TextField v-else v-model:value="reason" :label="label" required multiline :rows="2" />
      </template>
      <template #actions>
        <div ref="actions" class="bx-confirm__actions">
          <Button
            :variant="danger ? 'danger' : 'primary'"
            :block="!isTablet"
            :disabled="!ready"
            :disabled-reason="missing"
            @click="confirm"
          >
            {{ confirmLabel }}
          </Button>
          <Button variant="ghost" :block="!isTablet" data-cancel @click="emit('cancel')">انصراف</Button>
        </div>
      </template>
    </component>
  </div>
</template>

<style scoped>
.bx-confirm { position: fixed; inset: 0; z-index: 60; }
.bx-confirm--sheet { flex-direction: column; justify-content: flex-end; align-items: stretch; padding: 0; }
.bx-confirm__body { margin: 0; }
.bx-confirm__actions { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: flex-start; width: 100%; }
.bx-confirm--sheet .bx-confirm__actions { flex-direction: column; align-items: stretch; }
</style>
