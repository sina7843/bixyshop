<script setup lang="ts">
// S-02: search field + results: server search over the published catalog (BIXY-02), or the sample catalog
// filtered on the client under ?fixture=design. Enter opens /search?q=… so the result can be linked.
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import EmptyState from '@/ds/EmptyState.vue'
import GameCard from '@/ds/GameCard.vue'
import Icon from '@/ds/Icon.vue'
import TextField from '@/ds/TextField.vue'
import { fixturesOn } from '@/fixtures'
import { matchGames, searchGames, useCatalog, type CatalogGame } from '@/lib/catalog'

const q = defineModel<string>('q', { default: '' })
const emit = defineEmits<{ done: [] }>()
const router = useRouter()
const sample = fixturesOn ? useCatalog().data : null
const remote = shallowRef<CatalogGame[]>([])
const searching = shallowRef(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  q,
  (v) => {
    if (sample) return
    clearTimeout(timer)
    const term = v.trim()
    remote.value = []
    searching.value = !!term
    if (!term) return
    timer = setTimeout(async () => {
      const hits = await searchGames(term).catch(() => [])
      if (q.value.trim() !== term) return
      remote.value = hits
      searching.value = false
    }, 250)
  },
  { immediate: true },
)
onUnmounted(() => clearTimeout(timer))
const results = computed(() => (sample ? matchGames(sample.value?.games ?? [], q.value) : remote.value))

const root = useTemplateRef<HTMLElement>('root')
// After the surrounding Modal / BottomSheet took the initial focus.
onMounted(() => requestAnimationFrame(() => root.value?.querySelector('input')?.focus()))

function submit() {
  if (!q.value.trim()) return
  emit('done')
  void router.push({ name: 'search', query: { q: q.value.trim() } })
}
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: S-02 -->
  <div ref="root" class="searchp">
    <form role="search" @submit.prevent="submit">
      <TextField
        v-model:value="q"
        placeholder="جست‌وجوی بازی یا گیفت‌کارت"
        :input-props="{ type: 'search', 'aria-label': 'جست‌وجوی بازی یا گیفت‌کارت', enterkeyhint: 'search', autocomplete: 'off', autofocus: true }"
      >
        <template #prefix><Icon name="search" :size="18" /></template>
      </TextField>
    </form>
    <ul v-if="results.length" class="searchp__list" @click="emit('done')">
      <li v-for="g in results" :key="g.slug">
        <GameCard layout="row" :name="g.name" :meta="`${g.faName}، ${g.meta}`" :to="{ name: 'game', params: { gameSlug: g.slug } }" />
      </li>
    </ul>
    <EmptyState v-else-if="q.trim() && !searching" size="sm" title="چیزی پیدا نشد" description="نام بازی را کوتاه‌تر یا به انگلیسی بنویسید." />
  </div>
</template>

<style scoped>
.searchp { display: flex; flex-direction: column; gap: var(--space-3); }
.searchp__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-2); }
</style>
