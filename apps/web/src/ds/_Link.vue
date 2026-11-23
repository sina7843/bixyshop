<script setup lang="ts">
// Link helper of the DS port. The React reference spreads `v(href)` onto <a>: a real href, or "#" with
// the click prevented. Here `to` (a vue-router location) wins, then `href`, then the inert "#".
// Classes and attributes fall through to the rendered <a>.
import type { RouteLocationRaw } from 'vue-router'

defineProps<{ to?: RouteLocationRaw; href?: string }>()
</script>

<template>
  <RouterLink v-if="to" :to="to"><slot /></RouterLink>
  <a v-else-if="href" :href="href"><slot /></a>
  <a v-else href="#" @click.prevent><slot /></a>
</template>
