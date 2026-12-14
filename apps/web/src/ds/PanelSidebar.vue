<script lang="ts">
import type { RouteLocationRaw } from 'vue-router'

export interface PanelSidebarItem {
  icon: string
  label: string
  active?: boolean
  badge?: number
  /** The colleague has no permission: shown with a lock, never navigates. The server must still refuse the action. */
  locked?: boolean
  to?: RouteLocationRaw
  href?: string
}

export interface PanelSidebarSection {
  title?: string
  items: PanelSidebarItem[]
}
</script>

<script setup lang="ts">
import { faDigits } from '@/lib/format'
import BxLink from './_Link.vue'
import Icon from './Icon.vue'
import IconButton from './IconButton.vue'

withDefaults(
  defineProps<{
    logoSrc?: string
    logoSrcDark?: string
    title?: string
    user?: string
    role?: string
    /** Signed-in staff phone (Latin digits, shown LTR under the role). */
    phone?: string
    sections?: PanelSidebarSection[]
  }>(),
  { title: 'پنل مدیریت', sections: () => [] },
)

const emit = defineEmits<{ select: [item: PanelSidebarItem]; logout: [] }>()
</script>

<template>
  <aside class="bx-side" aria-label="نوار کناری">
    <div class="bx-side__head">
      <template v-if="logoSrc">
        <img class="bx-logo bx-logo--light" :src="logoSrc" alt="بیکسی‌شاپ" />
        <img v-if="logoSrcDark" class="bx-logo bx-logo--dark" :src="logoSrcDark" alt="" aria-hidden="true" />
      </template>
      <b v-else class="bx-logo-text">بیکسی‌شاپ</b>
      <span class="bx-side__title">{{ title }}</span>
    </div>
    <nav class="bx-side__nav" aria-label="منوی پنل">
      <div v-for="(sec, i) in sections" :key="i" class="bx-side__sec">
        <div v-if="sec.title" class="bx-side__sectitle">{{ sec.title }}</div>
        <!-- A locked item gets neither `to` nor `href`: BxLink then renders a placeholder <a> without href. -->
        <BxLink
          v-for="(item, j) in sec.items"
          :key="j"
          :to="item.locked ? undefined : item.to"
          :href="item.locked ? undefined : item.href"
          :class="['bx-side__item', { 'is-on': item.active, 'is-locked': item.locked }]"
          :aria-current="item.active ? 'page' : undefined"
          :aria-disabled="item.locked || undefined"
          @click="item.locked || emit('select', item)"
        >
          <Icon :name="item.icon" :size="20" />
          <span class="bx-side__label">{{ item.label }}</span>
          <Icon v-if="item.locked" name="lock" :size="14" />
          <span v-else-if="item.badge" class="bx-side__badge">{{ faDigits(item.badge) }}</span>
        </BxLink>
      </div>
    </nav>
    <div v-if="user" class="bx-side__user">
      <span class="bx-avatar">{{ user.slice(0, 1) }}</span>
      <span><b>{{ user }}</b><small>{{ role }}</small><small v-if="phone"><bdi dir="ltr">{{ phone }}</bdi></small></span>
      <IconButton icon="logout" label="خروج" variant="ghost" size="sm" @click="emit('logout')" />
    </div>
  </aside>
</template>
