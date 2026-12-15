<script setup lang="ts">
import { computed, useId } from 'vue'
import Icon from './Icon.vue'

const props = withDefaults(
  defineProps<{
    label?: string
    id?: string
    placeholder?: string
    help?: string
    error?: string
    success?: boolean | string
    dir?: 'ltr' | 'rtl' | 'auto'
    prefix?: string
    suffix?: string
    required?: boolean
    readOnly?: boolean
    lockedReason?: string
    multiline?: boolean
    rows?: number
    /** Extra native attributes for the <input>/<textarea> (type, name, inputmode, autocomplete, maxlength, ...). */
    inputProps?: Record<string, unknown>
  }>(),
  { rows: 4 },
)

const value = defineModel<string>('value')
const emit = defineEmits<{ change: [value: string] }>()

const uid = useId()
const fieldId = computed(() => props.id || uid)
const state = computed(() => (props.error ? 'error' : props.success ? 'success' : null))

function onInput(e: Event) {
  const el = e.target as HTMLInputElement | HTMLTextAreaElement
  value.value = el.value
  // Auto-grow fallback for browsers without `field-sizing: content` (same as the reference).
  if (props.multiline && !(window.CSS && CSS.supports && CSS.supports('field-sizing', 'content'))) {
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }
}
</script>

<template>
  <div :class="['bx-field', state && `bx-field--${state}`, { 'bx-field--readonly': readOnly }]">
    <label v-if="label" class="bx-field__label" :for="fieldId">
      {{ label }}<span v-if="required" class="bx-field__req" aria-hidden="true">{{ ' *' }}</span>
    </label>
    <div :class="['bx-field__box', { 'bx-field__box--multi': multiline }]">
      <span v-if="$slots.prefix || prefix" class="bx-field__affix"><slot name="prefix">{{ prefix }}</slot></span>
      <span v-if="readOnly && lockedReason" class="bx-field__affix bx-field__state"><Icon name="lock" :size="16" /></span>
      <span v-if="state === 'success'" class="bx-field__affix bx-field__state bx-field__ok"><Icon name="check" :size="16" :stroke="2.4" /></span>
      <span v-if="state === 'error'" class="bx-field__affix bx-field__state bx-field__bad"><Icon name="alert" :size="16" /></span>
      <component
        :is="multiline ? 'textarea' : 'input'"
        :id="fieldId"
        class="bx-field__input"
        :value="value"
        :placeholder="placeholder"
        :dir="dir"
        :readonly="readOnly"
        :rows="multiline ? rows : undefined"
        :style="multiline ? { minHeight: `calc(${rows} * 1.7em + 20px)` } : undefined"
        :aria-invalid="error ? true : undefined"
        :aria-required="required || undefined"
        :aria-describedby="help || error || lockedReason ? fieldId + '-h' : undefined"
        v-bind="inputProps"
        @input="onInput"
        @change="emit('change', ($event.target as HTMLInputElement).value)"
      />
      <span v-if="$slots.suffix || suffix" class="bx-field__affix"><slot name="suffix">{{ suffix }}</slot></span>
    </div>
    <div v-if="error || success || help || lockedReason" :id="fieldId + '-h'" :class="['bx-field__help', { 'is-error': error, 'is-success': success }]">
      <Icon v-if="error" name="alert" :size="14" />
      <!-- #error: rich error text (e.g. a phone number in <bdi dir="ltr">); falls back to the `error` string. -->
      <span><slot v-if="error && $slots.error" name="error" /><template v-else>{{ error || (typeof success === 'string' ? success : null) || [lockedReason, help].filter(Boolean).join(' ') }}</template></span>
    </div>
  </div>
</template>
