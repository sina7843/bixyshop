<script lang="ts">
export type ToastTone = 'ok' | 'warn' | 'err' | 'info'

// Same icons as StatusChip's tone table (reference `L`); status is never colour alone.
const toneIcon: Record<ToastTone, string> = { ok: 'check-circle', warn: 'clock', err: 'alert', info: 'info' }
</script>

<script setup lang="ts">
import Icon from './Icon.vue'

withDefaults(defineProps<{ tone?: ToastTone; action?: string }>(), { tone: 'ok' })

const emit = defineEmits<{ action: [] }>()
</script>

<template>
  <div :class="['bx-toast', `bx-toast--${tone}`]" role="status">
    <Icon :name="toneIcon[tone]" :size="18" />
    <span class="bx-toast__text"><slot /></span>
    <slot name="action">
      <button v-if="action" type="button" class="bx-btn" @click="emit('action')">{{ action }}</button>
    </slot>
  </div>
</template>
