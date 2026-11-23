<script lang="ts">
import type { Tone } from './StatusChip.vue'

// Same table as StatusChip (`L` in the reference); `neutral` has no bx-notice--neutral CSS, as in the reference.
const toneIcon: Record<Tone, string> = { ok: 'check-circle', warn: 'clock', err: 'alert', info: 'info', brand: 'shield', neutral: 'dots' }
</script>

<script setup lang="ts">
import Icon from './Icon.vue'

withDefaults(
  defineProps<{
    tone?: Tone
    title?: string
    action?: string
    /** Declared as a prop so the close button renders only when the parent listens: `@close="..."`. */
    onClose?: () => void
  }>(),
  { tone: 'info' },
)
</script>

<template>
  <div :class="['bx-notice', `bx-notice--${tone}`]" :role="tone === 'err' ? 'alert' : 'status'">
    <span class="bx-notice__icon"><Icon :name="toneIcon[tone] || 'info'" :size="20" /></span>
    <div class="bx-notice__body">
      <div v-if="$slots.title || title" class="bx-notice__title"><slot name="title">{{ title }}</slot></div>
      <div v-if="$slots.default" class="bx-notice__text"><slot /></div>
      <div v-if="$slots.action || action" class="bx-notice__action"><slot name="action">{{ action }}</slot></div>
    </div>
    <button v-if="onClose" type="button" class="bx-notice__close" aria-label="بستن" @click="onClose()">
      <Icon name="x" :size="16" />
    </button>
  </div>
</template>
