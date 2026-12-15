<script lang="ts">
export interface AccordionItem {
  q: string
  a: string
}
</script>

<script setup lang="ts">
import Icon from './Icon.vue'

withDefaults(defineProps<{ items?: AccordionItem[] }>(), { items: () => [] })

// Index of the open item; -1 (or any index out of range) = all closed.
const open = defineModel<number>('open', { default: 0 })

// Native <details> handles click/Enter/Space; we only mirror its state so one item is open at a time.
function onToggle(e: Event, i: number) {
  if ((e.target as HTMLDetailsElement).open) open.value = i
  else if (open.value === i) open.value = -1
}
</script>

<template>
  <div class="bx-acc">
    <details v-for="(item, i) in items" :key="i" class="bx-acc__item" :open="i === open" @toggle="onToggle($event, i)">
      <summary>
        <span>{{ item.q }}</span>
        <Icon name="chevron-down" :size="18" />
      </summary>
      <div class="bx-acc__a">{{ item.a }}</div>
    </details>
  </div>
</template>
