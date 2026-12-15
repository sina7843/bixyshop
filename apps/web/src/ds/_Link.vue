<script setup lang="ts">
// Link helper of the DS port. `to` (a vue-router location) wins, then `href`. Without a destination it renders a
// placeholder <a> with no href (S-04: never a dead "#" link): same styles, not focusable, read as plain text.
// Classes and attributes fall through to the rendered <a>.
import type { RouteLocationRaw } from 'vue-router'

defineProps<{ to?: RouteLocationRaw; href?: string }>()
</script>

<template>
  <RouterLink v-if="to" :to="to"><slot /></RouterLink>
  <a v-else-if="href" :href="href"><slot /></a>
  <a v-else><slot /></a>
</template>
