<script lang="ts">
import type { RouteLocationRaw } from 'vue-router'

/** A main-menu entry. A plain string is the label only (placeholder link without href). */
export interface SiteHeaderLink {
  label: string
  to?: RouteLocationRaw
  href?: string
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import BxLink from './_Link.vue'
import Button from './Button.vue'
import Icon from './Icon.vue'
import IconButton from './IconButton.vue'

const props = withDefaults(
  defineProps<{
    /** default true: sticky with a gap from the top and sides */
    floating?: boolean
    logoSrc?: string
    logoSrcDark?: string
    cartCount?: number
    layout?: 'mobile' | 'desktop'
    links?: (string | SiteHeaderLink)[]
    user?: string
    /** Where the logo goes (home). Without either it is a placeholder link without href and without the «خانه» label (aria-label is not allowed on an <a> without href). */
    homeTo?: RouteLocationRaw
    homeHref?: string
    /** Optional navigation targets: the cart / account controls render as links instead of buttons. */
    cartTo?: RouteLocationRaw
    accountTo?: RouteLocationRaw
  }>(),
  { floating: true, cartCount: 0, layout: 'mobile', links: () => [] },
)

/** Label of the current main-menu entry. */
const active = defineModel<string>('active')

const emit = defineEmits<{ search: []; cart: []; menu: []; account: [] }>()

const items = computed<SiteHeaderLink[]>(() => props.links.map((l) => (typeof l === 'string' ? { label: l } : l)))
</script>

<template>
  <header :class="['bx-header', `bx-header--${layout}`, { 'bx-header--float': floating }]">
    <BxLink class="bx-header__logo" :to="homeTo" :href="homeHref" :aria-label="homeTo || homeHref ? 'بیکسی‌شاپ، خانه' : undefined">
      <template v-if="logoSrc">
        <img class="bx-logo bx-logo--light" :src="logoSrc" alt="بیکسی‌شاپ" />
        <img v-if="logoSrcDark" class="bx-logo bx-logo--dark" :src="logoSrcDark" alt="" aria-hidden="true" />
      </template>
      <b v-else class="bx-logo-text">بیکسی‌شاپ</b>
    </BxLink>
    <nav v-if="layout === 'desktop'" class="bx-header__nav" aria-label="منوی سایت">
      <BxLink
        v-for="item in items"
        :key="item.label"
        :to="item.to"
        :href="item.href"
        :class="{ 'is-active': item.label === active }"
        @click="active = item.label"
        >{{ item.label }}</BxLink
      >
    </nav>
    <div
      v-if="layout === 'desktop'"
      class="bx-header__search"
      role="button"
      tabindex="0"
      @click="emit('search')"
      @keydown.enter.prevent="emit('search')"
      @keydown.space.prevent="emit('search')"
    >
      <Icon name="search" :size="18" />
      <span>جست‌وجوی بازی یا گیفت‌کارت</span>
    </div>
    <div class="bx-header__actions">
      <IconButton v-if="layout === 'mobile'" icon="search" label="جست‌وجو" variant="ghost" @click="emit('search')" />
      <IconButton icon="cart" label="سبد خرید" :badge="cartCount || undefined" :to="cartTo" @click="emit('cart')" />
      <Button v-if="layout === 'desktop'" size="sm" variant="secondary" icon="user" :to="accountTo" @click="emit('account')">{{ user || 'ورود' }}</Button>
      <IconButton v-else icon="menu" label="منو" variant="ghost" @click="emit('menu')" />
    </div>
  </header>
</template>
