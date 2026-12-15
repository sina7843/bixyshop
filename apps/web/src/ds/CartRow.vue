<script lang="ts">
export interface CartRowField {
  label: string
  value: string | number
  /** IDs, emails, codes: Latin, left-to-right. */
  ltr?: boolean
}
</script>

<script setup lang="ts">
import { imageSet } from '@/lib/assets'
import { formatToman } from '@/lib/format'
import Icon from './Icon.vue'
import IconButton from './IconButton.vue'
import PriceTag from './PriceTag.vue'

withDefaults(
  defineProps<{
    game: string
    /** Package name; the `pkg` slot overrides it. */
    pkg?: string
    cover?: string
    fields?: CartRowField[]
    price: number
    oldPrice?: number
    priceChanged?: boolean
    /** One corrective sentence; the `error` slot overrides it. */
    error?: string
    editable?: boolean
  }>(),
  { fields: () => [], editable: true },
)

const emit = defineEmits<{ edit: []; remove: [] }>()
</script>

<template>
  <div :class="['bx-cartrow', priceChanged && 'is-changed', ($slots.error || error) && 'is-error']">
    <span class="bx-cartrow__cover" :style="cover ? { backgroundImage: imageSet(cover) } : undefined" />
    <div class="bx-cartrow__main">
      <div class="bx-cartrow__title">
        <b><slot name="pkg">{{ pkg }}</slot></b>
        <small dir="auto">{{ game }}</small>
      </div>
      <dl class="bx-cartrow__fields">
        <div v-for="(f, i) in fields" :key="i">
          <dt>{{ f.label }}</dt>
          <dd :dir="f.ltr ? 'ltr' : undefined">{{ f.value }}</dd>
        </div>
      </dl>
      <div v-if="priceChanged" class="bx-cartrow__changed">
        <Icon name="refresh" :size="14" />
        <span>قیمت به‌روز شد:</span>
        <span class="bx-cartrow__chg">
          <template v-if="oldPrice != null">
            <s>{{ formatToman(oldPrice) }}</s>
            <span aria-hidden="true">←</span>
          </template>
          <b>{{ formatToman(price) }} تومان</b>
        </span>
      </div>
      <div v-if="$slots.error || error" class="bx-cartrow__err">
        <Icon name="alert" :size="14" />
        <slot name="error">{{ error }}</slot>
      </div>
    </div>
    <div class="bx-cartrow__side">
      <PriceTag :amount="price" size="sm" />
      <div v-if="editable" class="bx-cartrow__acts">
        <IconButton icon="edit" label="ویرایش اطلاعات اکانت" variant="ghost" size="sm" @click="emit('edit')" />
        <IconButton icon="trash" label="حذف از سبد" variant="ghost" size="sm" @click="emit('remove')" />
      </div>
    </div>
  </div>
</template>
