<script setup lang="ts">
import IconButton from './IconButton.vue'

withDefaults(defineProps<{ placeholder?: string; note?: string }>(), { placeholder: 'پیام خود را بنویسید' })

const value = defineModel<string>('value', { default: '' })
const emit = defineEmits<{ send: [text: string]; change: [value: string] }>()

// The parent clears the field through v-model once it accepts the message.
function send() {
  const text = value.value.trim()
  if (text) emit('send', text)
}

function onEnter(e: KeyboardEvent) {
  if (!e.isComposing) send()
}
</script>

<template>
  <div class="bx-composer">
    <small v-if="$slots.note || note" class="bx-composer__note"><slot name="note">{{ note }}</slot></small>
    <div class="bx-composer__row">
      <input v-model="value" :placeholder="placeholder" :aria-label="placeholder" @input="emit('change', value)" @keydown.enter="onEnter" />
      <IconButton icon="send" label="ارسال" variant="brand" @click="send" />
    </div>
  </div>
</template>
