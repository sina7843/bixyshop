<script lang="ts">
export type Tone = 'ok' | 'warn' | 'err' | 'info' | 'brand' | 'neutral'

// Status is never shown by colour alone: always text and an icon (DS-03). Each tone has a default icon:
// check for done, clock for waiting, alert for needs-attention, info for neutral.
const toneIcon: Record<Tone, string> = { ok: 'check-circle', warn: 'clock', err: 'alert', info: 'info', brand: 'shield', neutral: 'info' }
</script>

<script setup lang="ts">
import { computed } from 'vue'
import Icon from './Icon.vue'

const props = withDefaults(defineProps<{ tone?: Tone; icon?: string; size?: 'sm' | 'md' }>(), { tone: 'neutral', size: 'md' })

const iconName = computed(() => props.icon || toneIcon[props.tone])
</script>

<template>
  <span :class="['bx-chip', `bx-chip--${tone}`, `bx-chip--${size}`]">
    <Icon :name="iconName" :size="size === 'sm' ? 12 : 14" :stroke="2.2" />
    <slot />
  </span>
</template>
