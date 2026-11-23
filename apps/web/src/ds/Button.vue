<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import BxLink from './_Link.vue'
import Icon from './Icon.vue'
import Spinner from './Spinner.vue'

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'brand'
    size?: 'sm' | 'md' | 'lg'
    icon?: string
    iconEnd?: string
    block?: boolean
    loading?: boolean
    disabled?: boolean
    disabledReason?: string
    /** Navigation instead of an action: renders the same pill as a link. */
    to?: RouteLocationRaw
    href?: string
  }>(),
  { variant: 'secondary', size: 'md' },
)

const isLink = computed(() => Boolean(props.to || props.href))
const iconSize = computed(() => (props.size === 'sm' ? 16 : 18))
</script>

<template>
  <component
    :is="isLink ? BxLink : 'button'"
    v-bind="isLink ? { to, href } : { type: 'button', disabled: disabled || loading }"
    :class="['bx-btn', `bx-btn--${variant}`, `bx-btn--${size}`, { 'bx-btn--block': block, 'is-loading': loading }]"
    :aria-busy="loading || undefined"
    :title="disabled && disabledReason ? disabledReason : undefined"
  >
    <Spinner v-if="loading" :size="size === 'sm' ? 14 : 18" />
    <Icon v-else-if="icon" :name="icon" :size="iconSize" />
    <span v-if="$slots.default" class="bx-btn__label"><slot /></span>
    <Icon v-if="iconEnd && !loading" :name="iconEnd" :size="iconSize" />
  </component>
</template>
