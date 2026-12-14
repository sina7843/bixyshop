<script setup lang="ts">
// `ariaLabel` also receives a kebab-case `aria-label` attribute (Vue camelizes it), so the name lands on the input, not on the <label>.
// `ariaDescribedby`: id of a visible reason (e.g. why the switch is disabled), read with the switch.
defineProps<{ label?: string; ariaLabel?: string; ariaDescribedby?: string; description?: string; disabled?: boolean }>()
const checked = defineModel<boolean>('checked', { default: false })
const emit = defineEmits<{ change: [checked: boolean] }>()

function onChange(e: Event) {
  checked.value = (e.target as HTMLInputElement).checked
  emit('change', checked.value)
}
</script>

<template>
  <label :class="['bx-choice bx-choice--switch', disabled && 'is-disabled']">
    <span class="bx-choice__text">
      <span class="bx-choice__label"><slot name="label">{{ label }}</slot></span>
      <span v-if="$slots.description || description" class="bx-choice__desc"><slot name="description">{{ description }}</slot></span>
    </span>
    <input type="checkbox" role="switch" class="bx-choice__native" :checked="checked" :disabled="disabled" :aria-label="ariaLabel || undefined" :aria-describedby="ariaDescribedby || undefined" @change="onChange" />
    <span class="bx-switch" aria-hidden="true"><span></span></span>
  </label>
</template>
