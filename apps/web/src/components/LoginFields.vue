<script setup lang="ts">
// V-04 (client voice): order fields of a «ورود به اکانت» package, including the «رمز» type.
// UI only until PRD-01: nothing here is sent or stored (IMPLEMENTATION_DECISIONS.md line 22 still forbids game passwords).
import { ref } from 'vue'
import { IconButton, Notice, Select, TextField } from '@/ds'

defineProps<{ notice: string; types: readonly string[] }>()
const model = defineModel<{ account: string; password: string; type: string }>({ required: true })
const shown = ref(false)
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: V-04 -->
  <Notice tone="info" class="lf-notice">{{ notice }}</Notice>
  <TextField v-model:value="model.account" label="ایمیل یا شماره‌ی اکانت" dir="ltr" required :input-props="{ autocomplete: 'off' }" />
  <TextField
    v-model:value="model.password"
    label="رمز اکانت"
    dir="ltr"
    required
    :input-props="{ type: shown ? 'text' : 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: false }"
  >
    <template #suffix>
      <IconButton :icon="shown ? 'lock' : 'eye'" :label="shown ? 'پنهان کردن رمز' : 'نمایش رمز'" variant="ghost" @click="shown = !shown" />
    </template>
  </TextField>
  <Select v-model:value="model.type" label="نوع ورود به اکانت" :options="[...types]" />
</template>

<style scoped>
.lf-notice {
  grid-column: 1 / -1;
}
</style>
