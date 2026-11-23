<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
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
  props.image ? { '--hero-img': `url(${props.image})`, '--hero-img-dark': `url(${props.imageDark || props.image})` } : undefined,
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
    <div v-if="dots > 1" class="bx-hero__dots" aria-hidden="true">
      <i v-for="x in dots" :key="x" :class="x - 1 === active ? 'is-on' : ''" />
    </div>
  </section>
</template>
