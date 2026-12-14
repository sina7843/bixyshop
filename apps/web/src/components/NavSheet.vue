<script setup lang="ts">
// Mobile navigation sheet: the store «منو» (S-01) and the admin «بیشتر» (S-05). Built from the DS BottomSheet and
// the PanelSidebar item styles; Esc, a scrim tap or a link closes it, and BottomSheet gives focus back to the opener.
import type { RouteLocationRaw } from 'vue-router'
import BottomSheet from '@/ds/BottomSheet.vue'
import Icon from '@/ds/Icon.vue'
import { faDigits } from '@/lib/format'

export interface NavSheetItem {
  icon: string
  label: string
  /** Omitted: an action row (emits `action` with the label), e.g. «خروج از حساب». */
  to?: RouteLocationRaw
  active?: boolean
  badge?: number
}

defineProps<{ title: string; sections: { title?: string; items: NavSheetItem[] }[] }>()
const emit = defineEmits<{ close: []; action: [label: string] }>()
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: S-01, S-05 -->
  <div class="navsheet" @click.self="emit('close')">
    <BottomSheet :title="title" @close="emit('close')">
      <nav class="navsheet__nav" :aria-label="title">
        <div v-for="(sec, i) in sections" :key="i" :class="['navsheet__sec', { 'navsheet__sec--split': i > 0 }]">
          <div v-if="sec.title" class="bx-side__sectitle">{{ sec.title }}</div>
          <template v-for="item in sec.items" :key="item.label">
            <RouterLink
              v-if="item.to"
              :to="item.to"
              :class="['bx-side__item', 'navsheet__item', { 'is-on': item.active }]"
              :aria-current="item.active ? 'page' : undefined"
              @click="emit('close')"
            >
              <Icon :name="item.icon" :size="20" />
              <span class="bx-side__label">{{ item.label }}</span>
              <span v-if="item.badge" class="bx-side__badge">{{ faDigits(item.badge) }}</span>
            </RouterLink>
            <button v-else type="button" class="bx-side__item navsheet__item navsheet__btn" @click="emit('action', item.label)">
              <Icon :name="item.icon" :size="20" />
              <span class="bx-side__label">{{ item.label }}</span>
            </button>
          </template>
        </div>
      </nav>
    </BottomSheet>
  </div>
</template>

<style scoped>
.navsheet { position: fixed; inset: 0; z-index: 50; display: flex; flex-direction: column; justify-content: flex-end; background: var(--overlay); }
.navsheet :deep(.bx-sheet) { max-height: 85dvh; overflow-y: auto; box-sizing: border-box; }
.navsheet__nav { display: flex; flex-direction: column; gap: var(--space-2); }
.navsheet__sec { display: flex; flex-direction: column; gap: 2px; }
.navsheet__sec--split { border-top: 1px solid var(--line); padding-top: var(--space-2); }
.navsheet__item { min-height: 44px; box-sizing: border-box; }
.navsheet__btn { width: 100%; border: 0; background: none; font: inherit; font-weight: 700; font-size: 13.5px; text-align: start; cursor: pointer; }
</style>
