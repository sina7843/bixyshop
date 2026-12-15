<script lang="ts">
let reasonSeq = 0
</script>

<script setup lang="ts">
import { computed, useAttrs } from 'vue'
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

defineOptions({ inheritAttrs: false })

const isLink = computed(() => Boolean(props.to || props.href))
// DS-05: a disabled button says why in visible text under it (12px, --fg-3), linked with aria-describedby;
// title stays too. Then the button sits in a wrapper that takes the page's class/style.
const showReason = computed(() => Boolean(!isLink.value && props.disabled && !props.loading && props.disabledReason))
const reasonId = `bx-btn-reason-${++reasonSeq}`
const attrs = useAttrs()
const btnAttrs = computed(() => {
  const rest: Record<string, unknown> = { ...attrs }
  delete rest.class
  delete rest.style
  return { ...rest, 'aria-describedby': [rest['aria-describedby'], reasonId].filter(Boolean).join(' ') }
})
const iconSize = computed(() => (props.size === 'sm' ? 16 : 18))
</script>

<template>
  <span v-if="showReason" :class="['bx-btn-wrap', { 'bx-btn-wrap--block': block }, $attrs.class]" :style="$attrs.style as never">
    <button
      v-bind="btnAttrs"
      type="button"
      disabled
      :class="['bx-btn', `bx-btn--${variant}`, `bx-btn--${size}`, { 'bx-btn--block': block }]"
      :title="disabledReason"
    >
      <Icon v-if="icon" :name="icon" :size="iconSize" />
      <span v-if="$slots.default" class="bx-btn__label"><slot /></span>
      <Icon v-if="iconEnd" :name="iconEnd" :size="iconSize" />
    </button>
    <small :id="reasonId" class="bx-btn__reason">{{ disabledReason }}</small>
  </span>
  <component
    v-else
    :is="isLink ? BxLink : 'button'"
    v-bind="{ ...$attrs, ...(isLink ? { to, href } : { type: 'button', disabled: disabled || loading }) }"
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
