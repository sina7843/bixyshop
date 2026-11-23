<script lang="ts">
export type ChatSender = 'me' | 'agent' | 'system'
</script>

<script setup lang="ts">
// `sender` wins over `from` (same meaning); default is 'me'.
defineProps<{ sender?: ChatSender; from?: ChatSender; time?: string; name?: string }>()
</script>

<template>
  <div :class="['bx-bubble', `bx-bubble--${sender || from || 'me'}`]">
    <b v-if="$slots.name || name" class="bx-bubble__name"><slot name="name">{{ name }}</slot></b>
    <div class="bx-bubble__text"><slot /></div>
    <small v-if="$slots.time || time"><slot name="time">{{ time }}</slot></small>
  </div>
</template>
