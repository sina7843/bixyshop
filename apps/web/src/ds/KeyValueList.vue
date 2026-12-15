<script lang="ts">
export interface KeyValueItem {
  label: string
  /** Plain value. For rich content (a chip, a `.bx-id`) use the `value` slot. */
  value?: string | number
  ltr?: boolean
  /** Shows the copy button. */
  copy?: boolean
  /** Text put on the clipboard; defaults to the rendered text of the value. */
  copyText?: string
}
</script>

<script setup lang="ts">
import IconButton from './IconButton.vue'

withDefaults(defineProps<{ items?: KeyValueItem[]; columns?: 1 | 2 }>(), { items: () => [], columns: 1 })

const emit = defineEmits<{ copy: [text: string, item: KeyValueItem] }>()

function copy(event: MouseEvent, item: KeyValueItem) {
  // The button has no text of its own, so the dd's text is the value as rendered (slot included).
  const dd = (event.currentTarget as HTMLElement).closest('dd')
  const text = item.copyText ?? dd?.textContent?.trim() ?? ''
  // Clipboard API is missing on insecure origins; the event still lets the page react.
  navigator.clipboard?.writeText(text).catch(() => {})
  emit('copy', text, item)
}
</script>

<template>
  <dl :class="['bx-kv', columns === 2 && 'bx-kv--2']">
    <div v-for="(item, i) in items" :key="i">
      <dt><slot name="label" :item="item" :index="i">{{ item.label }}</slot></dt>
      <dd :dir="item.ltr ? 'ltr' : undefined">
        <slot name="value" :item="item" :index="i">{{ item.value }}</slot>
        <IconButton v-if="item.copy" icon="copy" label="کپی" variant="ghost" size="sm" @click="copy($event, item)" />
      </dd>
    </div>
  </dl>
</template>
