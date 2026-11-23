<script lang="ts">
export interface LevelStep {
  title: string
  note?: string
  state?: 'done' | 'current' | 'waiting' | 'error' | 'todo'
}
</script>

<script setup lang="ts">
import Icon from './Icon.vue'
import ProgressSteps from './ProgressSteps.vue'

withDefaults(
  defineProps<{ current?: string; required?: string; reason?: string; steps?: LevelStep[]; action?: string }>(),
  { current: 'سطح ۱', required: 'سطح ۲' },
)
</script>

<template>
  <section class="bx-level">
    <div class="bx-level__row">
      <div>
        <small>سطح فعلی شما</small>
        <b><slot name="current">{{ current }}</slot></b>
      </div>
      <Icon name="arrow-left" :size="20" />
      <div class="is-req">
        <small>لازم برای این خرید</small>
        <b><slot name="required">{{ required }}</slot></b>
      </div>
    </div>
    <p v-if="$slots.reason || reason" class="bx-level__reason">
      <Icon name="info" :size="16" /><slot name="reason">{{ reason }}</slot>
    </p>
    <ProgressSteps v-if="steps" :steps="steps" />
    <div v-if="$slots.action || action" class="bx-level__act">
      <slot name="action">{{ action }}</slot>
    </div>
  </section>
</template>
