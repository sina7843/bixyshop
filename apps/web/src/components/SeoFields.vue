<script setup lang="ts">
// The «سئو» fields of the blog editor, shared with the game page content form (F-UI-12 b): address, search title,
// meta description and the Google preview. Fragment root, so the parent card's gap spaces the fields.
// Counters: «{n} از ۶۰» / «{n} از ۱۶۰»; over the limit they turn into the error text. `titleHelp` / `metaHelp`
// override them (the blog board's fixed sample counters).
import { computed } from 'vue'
import { TextField } from '@/ds'
import { faDigits } from '@/lib/format'

const props = defineProps<{
  slugLabel: string
  titleLabel: string
  slugPrefix?: string
  seoPath: string
  titleHelp?: string
  metaHelp?: string
}>()
const slug = defineModel<string>('slug', { default: '' })
const title = defineModel<string>('title', { default: '' })
const meta = defineModel<string>('meta', { default: '' })

const count = (s: string, max: number) => `${faDigits([...s].length)} از ${faDigits(max)}`
const titleOver = computed(() => !props.titleHelp && [...title.value].length > 60)
const metaOver = computed(() => !props.metaHelp && [...meta.value].length > 160)
</script>

<template>
  <TextField v-model:value="slug" :label="slugLabel" dir="ltr" :prefix="slugPrefix" />
  <TextField
    v-model:value="title"
    :label="titleLabel"
    :help="titleOver ? undefined : (titleHelp ?? count(title, 60))"
    :error="titleOver ? `${count(title, 60)}؛ کوتاه‌تر بنویسید.` : undefined"
  />
  <TextField
    v-model:value="meta"
    label="توضیح متا"
    multiline
    :rows="3"
    :help="metaOver ? undefined : (metaHelp ?? count(meta, 160))"
    :error="metaOver ? `${count(meta, 160)}؛ کوتاه‌تر بنویسید.` : undefined"
  />
  <div class="seo__serp">
    <span class="seo__serp-cap">پیش‌نمایش در گوگل</span>
    <bdi dir="ltr" class="seo__serp-url">{{ seoPath }}{{ slug }}</bdi>
    <b class="seo__serp-title">{{ title }}</b>
    <span class="seo__serp-desc">{{ meta }}</span>
  </div>
</template>

<style scoped>
.seo__serp { display: flex; flex-direction: column; gap: 2px; padding: 12px; border-radius: 14px; background: var(--surface-2); }
.seo__serp-cap { font-size: 11.5px; color: var(--fg-3); }
.seo__serp-url { font-size: 12px; color: var(--ok); text-align: start; /* LTR URL: the visual left */ }
.seo__serp-title { font-size: 15px; line-height: 24px; color: var(--brand-fg); }
.seo__serp-desc { font-size: 12.5px; line-height: 20px; color: var(--fg-2); }
</style>
