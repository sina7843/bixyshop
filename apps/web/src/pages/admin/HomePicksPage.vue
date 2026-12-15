<script setup lang="ts">
// F-UI-12 (a) (D16): what the home page shows under «پرفروش‌ها» (automatic or a manual, ordered pick) and
// «پیشنهاد ویژه» (manual only, scenario 8). Opened from «متن صفحه‌ها» on the texts page.
// API: GET/PUT /admin/content/home (docs/stage-notes/BIXY-02.md).
import { computed, ref, watch } from 'vue'
import { Breadcrumb, Button, IconButton, SegmentedControl, Select } from '@/ds'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

type Fx = typeof import('@/fixtures/screens/s5-admin-home-picks').default
const { data: fx, state: screen, retry } = useScreen<Fx>('s5-admin-home-picks')

const crumbs = [{ label: 'متن‌ها و پیامک‌ها', to: { name: 'admin-texts' } }, 'صفحه اصلی']
const MODES = [
  { value: 'auto', label: 'خودکار' },
  { value: 'manual', label: 'دستی' },
]
const mode = ref<string>('auto')
const picks = ref<string[]>([])
const offers = ref<string[]>([])
const addGame = ref('')
const addOffer = ref('')
watch(
  fx,
  (d) => {
    if (!d) return
    mode.value = d.bestsellerMode
    picks.value = [...d.bestsellers]
    offers.value = d.offers.map((o) => o.id)
  },
  { immediate: true },
)
const gameName = (slug: string) => fx.value?.games.find((g) => g.slug === slug)?.name ?? slug
const offerTitle = (id: string) => fx.value?.offerOptions.find((o) => o.id === id)?.title ?? id
const gameChoices = computed(() => (fx.value?.games ?? []).filter((g) => !picks.value.includes(g.slug)).map((g) => ({ value: g.slug, label: g.name })))
const offerChoices = computed(() => (fx.value?.offerOptions ?? []).filter((o) => !offers.value.includes(o.id)).map((o) => ({ value: o.id, label: o.title })))

function move(list: string[], i: number, by: -1 | 1) {
  const j = i + by
  if (j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j]!, list[i]!]
}
watch(addGame, (v) => {
  if (v) picks.value.push(v)
  addGame.value = ''
})
watch(addOffer, (v) => {
  if (v) offers.value.push(v)
  addOffer.value = ''
})
function save() {
  // API: PUT /admin/content/home { bestsellers: { mode, games[] }, offers[] }
  notConnected('HomePicksPage:save')
}
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: F-UI-12 (a) home picks -->
  <main v-if="fx" class="adm-page hp">
    <div class="hp__head">
      <Breadcrumb :items="crumbs" />
      <h1 class="hp__h1">صفحه اصلی</h1>
    </div>

    <section class="hp__card" aria-labelledby="hp-best">
      <h2 id="hp-best" class="hp__h2">پرفروش‌ها</h2>
      <SegmentedControl v-model:value="mode" :options="MODES" label="چیدمان پرفروش‌ها" />
      <p v-if="mode === 'auto'" class="hp__note">بازی‌ها به ترتیب فروش ۳۰ روز گذشته چیده می‌شوند.</p>
      <template v-else>
        <p class="hp__note">صفحه اصلی بازی‌ها را به همین ترتیب نشان می‌دهد.</p>
        <ol class="hp__list">
          <li v-for="(slug, i) in picks" :key="slug" class="hp__row">
            <span class="hp__n" aria-hidden="true">{{ i + 1 }}</span>
            <b class="hp__name"><bdi>{{ gameName(slug) }}</bdi></b>
            <IconButton class="hp__up" icon="chevron-down" :label="`بالا بردن ${gameName(slug)}`" variant="ghost" size="sm" :disabled="i === 0" @click="move(picks, i, -1)" />
            <IconButton icon="chevron-down" :label="`پایین بردن ${gameName(slug)}`" variant="ghost" size="sm" :disabled="i === picks.length - 1" @click="move(picks, i, 1)" />
            <IconButton icon="trash" :label="`برداشتن ${gameName(slug)}`" variant="ghost" size="sm" @click="picks.splice(i, 1)" />
          </li>
        </ol>
        <Select v-if="gameChoices.length" v-model:value="addGame" label="افزودن بازی" placeholder="انتخاب کنید" :options="gameChoices" />
      </template>
    </section>

    <section class="hp__card" aria-labelledby="hp-offer">
      <h2 id="hp-offer" class="hp__h2">پیشنهاد ویژه</h2>
      <p class="hp__note">پیشنهاد ویژه فقط دستی انتخاب می‌شود.</p>
      <ol class="hp__list">
        <li v-for="(id, i) in offers" :key="id" class="hp__row">
          <span class="hp__n" aria-hidden="true">{{ i + 1 }}</span>
          <b class="hp__name">{{ offerTitle(id) }}</b>
          <IconButton class="hp__up" icon="chevron-down" :label="`بالا بردن ${offerTitle(id)}`" variant="ghost" size="sm" :disabled="i === 0" @click="move(offers, i, -1)" />
          <IconButton icon="chevron-down" :label="`پایین بردن ${offerTitle(id)}`" variant="ghost" size="sm" :disabled="i === offers.length - 1" @click="move(offers, i, 1)" />
          <IconButton icon="trash" :label="`برداشتن ${offerTitle(id)}`" variant="ghost" size="sm" @click="offers.splice(i, 1)" />
        </li>
      </ol>
      <Select v-if="offerChoices.length" v-model:value="addOffer" label="افزودن پیشنهاد" placeholder="انتخاب کنید" :options="offerChoices" />
    </section>

    <div class="hp__actions">
      <Button variant="primary" :block="!isDesktop" icon="check" @click="save">ذخیره صفحه اصلی</Button>
    </div>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.hp__head { display: flex; flex-direction: column; gap: var(--space-1); }
.hp__h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.hp__card { display: flex; flex-direction: column; gap: var(--space-3); max-width: 720px; padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.hp__h2 { margin: 0; font-size: 15px; line-height: 24px; font-weight: 800; }
.hp__note { margin: 0; font-size: 12px; line-height: 20px; color: var(--fg-3); }
.hp__list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
.hp__row { display: flex; align-items: center; gap: var(--space-1); padding: 4px 10px; background: var(--surface-2); border-radius: 12px; }
.hp__n { width: 24px; flex: none; font-size: 12px; font-weight: 800; color: var(--fg-3); }
.hp__name { flex-grow: 1; min-width: 0; font-size: 13.5px; line-height: 20px; font-weight: 800; }
.hp__up :deep(svg) { transform: rotate(180deg); }
.hp__actions { max-width: 720px; }
@media (min-width: 1200px) {
  .hp__h1 { font-size: 24px; line-height: 36px; }
  .hp__card { padding: var(--space-4); border-radius: 20px; }
}
</style>
