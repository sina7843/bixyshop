<script setup lang="ts">
// Image helper of the DS port (G-01). For a URL from asset() it renders <picture> with AVIF and WebP sources and the
// PNG fallback <img>, the master's aspect-ratio (no layout shift; base.css, any page rule wins) and lazy loading; `eager` is for the one image above
// the fold (fetchpriority high). Any other URL renders a plain <img>. Classes and attributes fall through to the <img>.
// <picture> is display: contents (base.css), so the <img> keeps its place in flex and grid layouts, and the <img>
// carries the caller's scoped-style id, so the caller's scoped class rules (e.g. .offer__img) still reach it.
import { computed, getCurrentInstance } from 'vue'
import { designReview, sources, srcset } from '@/lib/assets'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ src: string; alt?: string; eager?: boolean }>()
const set = computed(() => sources(props.src))
const scope = getCurrentInstance()?.vnode.scopeId
const own = scope ? { [scope]: '' } : {}
// sizes="auto" (lazy images only) lets the browser pick the width for the rendered box; 100vw is the fallback.
const eager = computed(() => props.eager || designReview)
const sizes = computed(() => (eager.value ? '100vw' : 'auto, 100vw'))
const load = computed(() =>
  eager.value ? { loading: 'eager' as const, fetchpriority: props.eager ? ('high' as const) : undefined } : { loading: 'lazy' as const, decoding: 'async' as const },
)
</script>

<template>
  <picture v-if="set">
    <source type="image/avif" :srcset="srcset(set.avif, set.widths)" :sizes="sizes" />
    <source type="image/webp" :srcset="srcset(set.webp, set.widths)" :sizes="sizes" />
    <img v-bind="{ ...$attrs, ...own, ...load }" :src="src" :sizes="sizes" :alt="alt ?? ''" :style="{ '--bx-pic-ratio': `${set.width} / ${set.height}` }" />
  </picture>
  <img v-else v-bind="{ ...$attrs, ...own, ...load }" :src="src" :alt="alt ?? ''" />
</template>
