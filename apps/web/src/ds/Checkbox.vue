<script setup lang="ts">
import Icon from './Icon.vue'

// `ariaLabel` also receives a kebab-case `aria-label` attribute (Vue normalises both to the same prop).
defineProps<{ label?: string; ariaLabel?: string; description?: string; indeterminate?: boolean; disabled?: boolean }>()
const checked = defineModel<boolean>('checked', { default: false })
const emit = defineEmits<{ change: [value: boolean] }>()
</script>

<template>
  <label :class="['bx-choice', { 'is-disabled': disabled }]">
    <input
      v-model="checked"
      type="checkbox"
      class="bx-choice__native"
      :indeterminate="indeterminate"
      :disabled="disabled"
      :aria-label="ariaLabel || undefined"
      @change="emit('change', checked)"
    />
    <span :class="['bx-check', { 'is-mixed': indeterminate }]" aria-hidden="true">
      <Icon :name="indeterminate ? 'minus' : 'check'" :size="14" :stroke="2.6" />
    </span>
    <span class="bx-choice__text">
      <span class="bx-choice__label"><slot name="label">{{ label }}</slot></span>
      <span v-if="$slots.description || description" class="bx-choice__desc"><slot name="description">{{ description }}</slot></span>
    </span>
  </label>
</template>
