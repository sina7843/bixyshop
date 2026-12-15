<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { imageSet } from '@/lib/assets'
import { faDigits } from '@/lib/format'
import Button from './Button.vue'

const props = withDefaults(
  defineProps<{
    image?: string
    imageDark?: string
    eyebrow?: string
    title?: string
    description?: string
    cta?: string
    size?: 'mobile' | 'desktop'
    dots?: number
    /** Where the CTA goes. Without `to`/`href` the CTA is a plain button and `cta` is emitted. */
    to?: RouteLocationRaw
    href?: string
  }>(),
  { cta: 'خرید', size: 'mobile', dots: 3 },
)

const emit = defineEmits<{ cta: [] }>()

// Index of the banner shown by the carousel that owns this component; drives the dots.
const active = defineModel<number>('active', { default: 0 })

const heroStyle = computed(() =>
  props.image ? { '--hero-img': imageSet(props.image), '--hero-img-dark': imageSet(props.imageDark || props.image) } : undefined,
)
</script>

<template>
  <section :class="['bx-hero', `bx-hero--${size}`]" :style="heroStyle">
    <div class="bx-hero__text">
      <span v-if="$slots.eyebrow || eyebrow" class="bx-hero__eyebrow"><slot name="eyebrow">{{ eyebrow }}</slot></span>
      <h2 class="bx-hero__title"><slot name="title">{{ title }}</slot></h2>
      <p v-if="$slots.description || description" class="bx-hero__desc"><slot name="description">{{ description }}</slot></p>
      <Button variant="primary" :size="size === 'desktop' ? 'lg' : 'sm'" icon-end="arrow-left" :to="to" :href="href" @click="emit('cta')">
        <slot name="cta">{{ cta }}</slot>
      </Button>
    </div>
    <!-- F-IMG-02: the dots pick a banner of the carousel; same drawn dots, each in its own 24×24 button. -->
    <div v-if="dots > 1" class="bx-hero__dots">
      <button
        v-for="x in dots"
        :key="x"
        type="button"
        class="bx-hero__dot"
        :aria-label="`بنر ${faDigits(x)} از ${faDigits(dots)}`"
        :aria-current="x - 1 === active ? 'true' : undefined"
        @click="active = x - 1"
      >
        <i :class="x - 1 === active ? 'is-on' : ''" />
      </button>
    </div>
  </section>
</template>

<style scoped>
/* WCAG 2.5.8 (axe target-size): a ::before hit area does not count and would overlap the 5px gaps, so each dot is a
   real 24×24 button. Same drawn dot; the dots are 24px apart (was 11px) and sit at the same height (bottom 12px). */
.bx-hero__dots { gap: 0; bottom: 3px; }
.bx-hero__dot { display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; border: 0; background: none; cursor: pointer; }
</style>
