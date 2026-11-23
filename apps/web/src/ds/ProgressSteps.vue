<script lang="ts">
export type ProgressStepState = 'done' | 'current' | 'waiting' | 'error' | 'todo'
export interface ProgressStep { title: string; note?: string; state?: ProgressStepState }
</script>

<script setup lang="ts">
import { faDigits } from '@/lib/format'
import Icon from './Icon.vue'

withDefaults(defineProps<{ steps?: ProgressStep[]; compact?: boolean }>(), { steps: () => [] })
</script>

<template>
  <ol :class="['bx-steps', compact && 'bx-steps--compact']">
    <li
      v-for="(step, i) in steps"
      :key="i"
      :class="['bx-steps__item', `is-${step.state || 'todo'}`]"
      :aria-current="step.state === 'current' ? 'step' : undefined"
    >
      <span class="bx-steps__dot">
        <Icon v-if="step.state === 'done'" name="check" :size="14" :stroke="2.6" />
        <Icon v-else-if="step.state === 'error'" name="x" :size="14" :stroke="2.6" />
        <template v-else>{{ faDigits(i + 1) }}</template>
      </span>
      <span class="bx-steps__text">
        <span class="bx-steps__title">{{ step.title }}</span>
        <span v-if="step.note" class="bx-steps__note">{{ step.note }}</span>
      </span>
    </li>
  </ol>
</template>
