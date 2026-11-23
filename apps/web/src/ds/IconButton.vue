<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { faDigits } from '@/lib/format'
import BxLink from './_Link.vue'
import Icon from './Icon.vue'

const props = withDefaults(
  defineProps<{
    icon: string
    /** Accessible name (also the tooltip). Required: the button has no visible text. */
    label: string
    variant?: 'soft' | 'ghost' | 'brand'
    size?: 'sm' | 'md'
    badge?: number | string
    disabled?: boolean
    to?: RouteLocationRaw
    href?: string
  }>(),
  { variant: 'soft', size: 'md' },
)

const isLink = computed(() => Boolean(props.to || props.href))
</script>

<template>
  <component
    :is="isLink ? BxLink : 'button'"
    v-bind="isLink ? { to, href } : { type: 'button', disabled }"
    :aria-label="label"
    :title="label"
    :class="['bx-ibtn', `bx-ibtn--${variant}`, `bx-ibtn--${size}`]"
  >
    <Icon :name="icon" :size="size === 'sm' ? 18 : 20" />
    <span v-if="badge" class="bx-ibtn__badge">{{ typeof badge === 'number' ? faDigits(badge) : badge }}</span>
  </component>
</template>
