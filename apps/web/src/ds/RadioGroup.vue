<script lang="ts">
export interface RadioOption {
  value: string
  label: string
  description?: string
  /** Short text beside the option; the `aside` slot can replace it with a status chip. */
  aside?: string
  disabled?: boolean
}
</script>

<script setup lang="ts">
import { useId } from 'vue'

const uid = useId()

withDefaults(
  defineProps<{
    /** Defaults to a generated id so two groups on one page never merge into one. */
    name?: string
    label?: string
    variant?: 'plain' | 'card'
    options?: RadioOption[]
  }>(),
  { variant: 'plain', options: () => [] },
)

const value = defineModel<string>('value')
const emit = defineEmits<{ change: [value: string] }>()

function pick(v: string) {
  value.value = v
  emit('change', v)
}
</script>

<template>
  <!-- Native radios sharing one name: arrow keys, roving focus and the radiogroup semantics come from the browser. -->
  <fieldset :class="['bx-radios', `bx-radios--${variant}`]">
    <legend v-if="label" class="bx-field__label">{{ label }}</legend>
    <label
      v-for="d in options"
      :key="d.value"
      :class="['bx-choice', { 'bx-choice--card': variant === 'card', 'is-disabled': d.disabled }]"
    >
      <input
        type="radio"
        :name="name || uid"
        class="bx-choice__native"
        :value="d.value"
        :checked="d.value === value"
        :disabled="d.disabled"
        @change="pick(d.value)"
      />
      <span class="bx-radio" aria-hidden="true"></span>
      <span class="bx-choice__text">
        <span class="bx-choice__label">{{ d.label }}</span>
        <span v-if="d.description" class="bx-choice__desc">{{ d.description }}</span>
      </span>
      <span v-if="d.aside" class="bx-choice__aside"><slot name="aside" :option="d">{{ d.aside }}</slot></span>
    </label>
  </fieldset>
</template>
