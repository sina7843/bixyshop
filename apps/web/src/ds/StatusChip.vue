<script lang="ts">
export type Tone = 'ok' | 'warn' | 'err' | 'info' | 'brand' | 'neutral'

// Status is never shown by colour alone: every tone has an icon.
const toneIcon: Record<Tone, string> = { ok: 'check-circle', warn: 'clock', err: 'alert', info: 'info', brand: 'shield', neutral: 'dots' }
</script>

<script setup lang="ts">
import { computed } from 'vue'
import Icon from './Icon.vue'

const props = withDefaults(
  // `icon: undefined` default on purpose: a prop whose type includes boolean is cast to false when absent,
  // and here "absent" (tone icon) and `false` (no icon) mean different things.
  defineProps<{ tone?: Tone; icon?: string | false; size?: 'sm' | 'md' }>(),
  { tone: 'neutral', size: 'md', icon: undefined },
)

const iconName = computed(() => (props.icon === false ? null : props.icon || toneIcon[props.tone]))
</script>

<template>
  <span :class="['bx-chip', `bx-chip--${tone}`, `bx-chip--${size}`]">
    <Icon v-if="iconName" :name="iconName" :size="size === 'sm' ? 12 : 14" :stroke="2.2" />
    <slot />
  </span>
</template>
