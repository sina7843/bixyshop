<script lang="ts">
import type { RouteLocationRaw } from 'vue-router'

/** A footer link: a plain label (inert "#", as in the reference) or a label with a destination. */
export type SiteFooterLink = string | { label: string; to?: RouteLocationRaw; href?: string }
export interface SiteFooterColumn {
  title: string
  links: SiteFooterLink[]
}
export interface SiteFooterContact {
  phone: string
  hours: string
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import BxLink from './_Link.vue'
import Button from './Button.vue'
import Icon from './Icon.vue'

const props = defineProps<{
  logoSrc?: string
  logoSrcDark?: string
  columns?: SiteFooterColumn[]
  contact?: SiteFooterContact
  /** Destination of the support button; without it the button emits `support`. */
  supportTo?: RouteLocationRaw
  supportHref?: string
}>()

const emit = defineEmits<{ support: [] }>()

// Sample content of the approved design; real contact data comes from the admin panel (A13).
const cols = computed<SiteFooterColumn[]>(
  () =>
    props.columns || [
      { title: 'فروشگاه', links: ['بازی‌های موبایل', 'بازی‌های کامپیوتر', 'گیفت‌کارت', 'پیشنهاد ویژه'] },
      { title: 'حساب', links: ['سفارش‌ها', 'کیف پول', 'احراز هویت', 'پشتیبانی'] },
      { title: 'بیکسی‌شاپ', links: ['بلاگ', 'تماس با ما'] },
    ],
)
const info = computed<SiteFooterContact>(() => props.contact || { phone: '021-0000 0000', hours: 'هر روز ۱۰ تا ۲۲' })

const link = (l: SiteFooterLink) => (typeof l === 'string' ? { label: l } : l)
</script>

<template>
  <footer class="bx-footer">
    <div class="bx-footer__brand">
      <template v-if="logoSrc">
        <img class="bx-logo bx-logo--light" :src="logoSrc" alt="بیکسی‌شاپ" />
        <img v-if="logoSrcDark" class="bx-logo bx-logo--dark" :src="logoSrcDark" alt="" aria-hidden="true" />
      </template>
      <b v-else class="bx-logo-text">بیکسی‌شاپ</b>
      <p>خرید خدمات و ارز بازی، با پرداخت امن و پیگیری هر سفارش.</p>
      <div class="bx-footer__contact">
        <span><Icon name="phone" :size="16" /><bdi dir="ltr">{{ info.phone }}</bdi></span>
        <span><Icon name="clock" :size="16" />{{ info.hours }}</span>
      </div>
      <Button size="sm" variant="secondary" icon="chat" :to="supportTo" :href="supportHref" @click="emit('support')">
        گفت‌وگو با پشتیبانی
      </Button>
    </div>
    <div v-for="(col, i) in cols" :key="i" class="bx-footer__col">
      <b>{{ col.title }}</b>
      <BxLink v-for="l in col.links.map(link)" :key="l.label" :to="l.to" :href="l.href">{{ l.label }}</BxLink>
    </div>
  </footer>
</template>
