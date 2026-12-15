<script setup lang="ts">
// Phase F forms and menus (fix pack layout rule): Modal from 768px, BottomSheet below; open while mounted (v-if).
// Modal/BottomSheet give the focus trap, Esc and the focus return. Without submitLabel it is a menu (no action row).
import { BottomSheet, Button, Modal } from '@/ds'
import { isTablet } from '@/lib/viewport'

withDefaults(defineProps<{ title: string; submitLabel?: string; width?: number }>(), { width: 480 })
const emit = defineEmits<{ submit: []; close: [] }>()
</script>

<template>
  <div :class="['bx-scrim', 'fd', { 'fd--sheet': !isTablet }]" @click.self="emit('close')">
    <component :is="isTablet ? Modal : BottomSheet" :title="title" v-bind="isTablet ? { width } : {}" @close="emit('close')">
      <form class="fd__form" novalidate @submit.prevent="emit('submit')"><slot /></form>
      <template v-if="submitLabel" #actions>
        <div class="fd__actions">
          <Button variant="primary" :block="!isTablet" @click="emit('submit')">{{ submitLabel }}</Button>
          <Button variant="ghost" :block="!isTablet" @click="emit('close')">انصراف</Button>
        </div>
      </template>
    </component>
  </div>
</template>

<style scoped>
.fd { position: fixed; inset: 0; z-index: 60; }
.fd--sheet { flex-direction: column; justify-content: flex-end; align-items: stretch; padding: 0; }
.fd :deep(.bx-modal) { max-height: 100%; overflow-y: auto; }
.fd :deep(.bx-sheet) { max-height: 92dvh; overflow-y: auto; }
.fd__form { display: flex; flex-direction: column; gap: var(--space-3); }
.fd__actions { display: flex; flex-wrap: wrap; gap: var(--space-2); width: 100%; }
.fd--sheet .fd__actions { flex-direction: column; align-items: stretch; }
</style>
