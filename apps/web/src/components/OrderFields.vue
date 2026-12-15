<script setup lang="ts">
// BIXY-02: the order-form fields of one package (admin-defined: text, number, choice). Values are Latin/LTR game
// identifiers. «رمز» never reaches here: the server refuses that type until PRD-01 (DECISIONS 2026-12-13 V-04).
import type { FieldIssue, OrderFieldDef } from '@bixyshop/shared'
import Select from '@/ds/Select.vue'
import TextField from '@/ds/TextField.vue'

defineProps<{ fields: OrderFieldDef[]; issues: FieldIssue[]; touched: boolean }>()
const values = defineModel<Record<string, string>>({ required: true })

const ISSUE_FA: Record<FieldIssue['code'], string> = {
  REQUIRED: 'این فیلد را پر کنید.',
  FORMAT: 'فقط رقم یا حروف لاتین بدون فاصله بنویسید.',
  LENGTH: 'تعداد نویسه‌ها درست نیست.',
  CHOICE: 'یکی از گزینه‌ها را انتخاب کنید.',
  UNKNOWN: 'این فیلد برای این بسته لازم نیست.',
  NOT_ACCEPTED: 'این اطلاعات پذیرفته نمی‌شود.',
}
const errorOf = (issues: FieldIssue[], key: string) => {
  const i = issues.find((x) => x.key === key)
  return i ? ISSUE_FA[i.code] : undefined
}
const lengthHelp = (f: OrderFieldDef) =>
  f.minLength && f.maxLength ? `${f.minLength.toLocaleString('fa-IR')} تا ${f.maxLength.toLocaleString('fa-IR')} نویسه` : undefined
</script>

<template>
  <template v-for="f in fields" :key="f.key">
    <Select
      v-if="f.type === 'choice'"
      :label="f.label"
      :options="f.options"
      :value="values[f.key] ?? ''"
      placeholder="انتخاب کنید"
      :help="f.help ?? undefined"
      :error="touched ? errorOf(issues, f.key) : undefined"
      @update:value="(v: string) => (values = { ...values, [f.key]: v })"
    />
    <TextField
      v-else
      :value="values[f.key] ?? ''"
      :label="f.label"
      dir="ltr"
      :required="f.required"
      :help="f.help ?? lengthHelp(f)"
      :error="touched ? errorOf(issues, f.key) : undefined"
      :input-props="{ inputmode: f.type === 'number' ? 'numeric' : 'text', autocomplete: 'off', spellcheck: 'false' }"
      @update:value="(v?: string) => (values = { ...values, [f.key]: v ?? '' })"
    />
  </template>
</template>
