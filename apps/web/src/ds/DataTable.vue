<script lang="ts">
export interface DataTableColumn {
  key: string
  label: string
  width?: number | string
  align?: 'right' | 'left' | 'center'
  ltr?: boolean
}

/** Identity of a row in `v-model:selected`: the value of its `rowKey` field, or its index when `rowKey` is not set. */
export type DataTableKey = string | number
</script>

<script setup lang="ts" generic="T extends object">
import { computed } from 'vue'
import { faDigits } from '@/lib/format'
import Icon from './Icon.vue'

const props = withDefaults(
  defineProps<{
    columns?: DataTableColumn[]
    /** Plain data. Rich cells (chips, ids) go in the `cell-<column key>` slot. A row with `_selected: true` starts selected. */
    rows?: T[]
    dense?: boolean
    selectable?: boolean
    /** Field that identifies a row in the selection. Without it the row index is used. */
    rowKey?: string
    /** Accessible name of the scrollable region; must be unique on the page. */
    label?: string
  }>(),
  { columns: () => [], rows: () => [], label: 'جدول' },
)

const selected = defineModel<DataTableKey[]>('selected')
const emit = defineEmits<{ change: [value: DataTableKey[]] }>()
defineSlots<{ [name: `cell-${string}`]: (props: { row: T; value: unknown; index: number; column: DataTableColumn }) => unknown }>()

const cell = (row: T, key: string) => (row as Record<string, unknown>)[key]
const keyOf = (row: T, index: number) => (props.rowKey ? (cell(row, props.rowKey) as DataTableKey) : index)

// Until the page binds v-model:selected (or the user toggles a row), the rows' `_selected` flags decide, as in the reference.
const sel = computed(() => selected.value ?? props.rows.flatMap((row, i) => (cell(row, '_selected') ? [keyOf(row, i)] : [])))
const allOn = computed(() => props.rows.length > 0 && props.rows.every((row, i) => sel.value.includes(keyOf(row, i))))

function commit(next: DataTableKey[]) {
  selected.value = next
  emit('change', next)
}
function toggle(key: DataTableKey) {
  commit(sel.value.includes(key) ? sel.value.filter((k) => k !== key) : [...sel.value, key])
}
function toggleAll() {
  commit(allOn.value ? [] : props.rows.map((row, i) => keyOf(row, i)))
}
</script>

<template>
  <div :class="['bx-table', { 'bx-table--dense': dense }]" role="region" tabindex="0" :aria-label="label">
    <table>
      <thead>
        <tr>
          <th v-if="selectable" class="bx-table__sel">
            <span
              :class="['bx-check', { 'is-on': allOn }]"
              role="checkbox"
              tabindex="0"
              :aria-checked="allOn ? 'true' : 'false'"
              aria-label="انتخاب همه ردیف‌ها"
              @click="toggleAll"
              @keydown.space.prevent="toggleAll"
            >
              <Icon v-if="allOn" name="check" :size="12" :stroke="3" />
            </span>
            <span class="bx-sr">انتخاب</span>
          </th>
          <th
            v-for="column in columns"
            :key="column.key"
            :style="{ width: typeof column.width === 'number' ? `${column.width}px` : column.width, textAlign: column.align }"
          >
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, i) in rows" :key="keyOf(row, i)" :class="{ 'is-sel': sel.includes(keyOf(row, i)) }">
          <td v-if="selectable" class="bx-table__sel">
            <span
              :class="['bx-check', { 'is-on': sel.includes(keyOf(row, i)) }]"
              role="checkbox"
              tabindex="0"
              :aria-checked="sel.includes(keyOf(row, i)) ? 'true' : 'false'"
              :aria-label="`انتخاب ردیف ${faDigits(i + 1)}`"
              @click="toggle(keyOf(row, i))"
              @keydown.space.prevent="toggle(keyOf(row, i))"
            >
              <Icon v-if="sel.includes(keyOf(row, i))" name="check" :size="12" :stroke="3" />
            </span>
          </td>
          <td v-for="column in columns" :key="column.key" :style="{ textAlign: column.align }" :dir="column.ltr ? 'ltr' : undefined">
            <slot :name="`cell-${column.key}`" :row="row" :value="cell(row, column.key)" :index="i" :column="column">{{ cell(row, column.key) }}</slot>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
