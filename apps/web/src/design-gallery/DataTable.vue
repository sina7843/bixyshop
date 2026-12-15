<script setup lang="ts">
// Gallery content of design-system/components/DataTable/preview.html, rendered with the app's components.
import DataTable, { type DataTableColumn } from '@/ds/DataTable.vue'
import FulfillmentChip, { type FulfillmentStatus } from '@/ds/FulfillmentChip.vue'
import PaymentChip, { type PaymentStatus } from '@/ds/PaymentChip.vue'

type Row = { _selected?: boolean; id: string; pkg: string; acc: string; pay?: PaymentStatus; ful: FulfillmentStatus; own: string }

const columns: DataTableColumn[] = [
  { key: 'id', label: 'سفارش / ردیف', width: 120 },
  { key: 'pkg', label: 'بسته' },
  { key: 'acc', label: 'اکانت مقصد', ltr: true },
  { key: 'pay', label: 'پرداخت' },
  { key: 'ful', label: 'انجام' },
  { key: 'own', label: 'مسئول' },
]

const rows: Row[] = [
  { id: '#1042-2', pkg: '325 یوسی، PUBG', acc: '5198700112', ful: 'queue', own: '—' },
  { _selected: true, id: '#1042-1', pkg: '325 یوسی، PUBG', acc: '5123456789', ful: 'progress', own: 'سارا' },
  { id: '#1040-1', pkg: '520 الماس، Free Fire', acc: '884120931', pay: 'refunded', ful: 'canceled', own: 'رضا' },
]
</script>

<template>
  <div class="bx-root pv" dir="rtl">
    <DataTable selectable :columns="columns" :rows="rows">
      <template #cell-id="{ row }"><bdi class="bx-id">{{ row.id }}</bdi></template>
      <template #cell-acc="{ row }"><span class="bx-id">{{ row.acc }}</span></template>
      <template #cell-pay="{ row }"><PaymentChip size="sm" :status="row.pay" /></template>
      <template #cell-ful="{ row }"><FulfillmentChip size="sm" :status="row.ful" /></template>
    </DataTable>
  </div>
</template>
