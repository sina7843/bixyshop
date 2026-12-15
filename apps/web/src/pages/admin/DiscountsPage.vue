<script setup lang="ts">
// s5-admin-discounts (A06): discount codes of the admin panel.
import { computed, reactive, ref, watch } from 'vue'
import { Button, Checkbox, FilterBar, SegmentedControl, Select, StatusChip, Switch, Tabs, TextField } from '@/ds'
import type { FilterChip } from '@/ds/FilterBar.vue'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-discounts').default>('s5-admin-discounts')

// API: GET /admin/discounts?tab&chips&query — the list is filtered by the server.
const tab = ref(0)
const query = ref('')
const chips = ref<FilterChip[]>([])
const formOpen = ref(false) // mobile: the form opens from «کد جدید»
const saving = ref(false)
const tried = ref(false)
const form = reactive({
  active: false,
  code: '',
  kind: '',
  amount: '',
  cap: '',
  minCart: '',
  scope: '',
  start: '',
  end: '',
  oncePerCustomer: false,
  stackOnSale: false,
  totalUses: '',
})

watch(
  fx,
  (f) => {
    if (!f) return
    chips.value = f.chips.map((c) => ({ ...c }))
    Object.assign(form, f.form)
  },
  { immediate: true },
)

const codeError = computed(() => (tried.value && !/^[A-Za-z0-9]+$/.test(form.code) ? 'حروف لاتین و عدد' : undefined))

function create() {
  tried.value = true
  if (codeError.value) return
  // API: POST /admin/discounts { ...form } — the server validates and stores the code.
  notConnected('DiscountsPage:create')
}
</script>

<template>
  <main v-if="fx" class="adm-page dsc">
    <div class="dsc__head">
      <div class="dsc__titles">
        <h1 class="dsc__h1">تخفیف‌ها</h1>
        <p v-if="isDesktop" class="dsc__lead">کد تخفیف برای سبد، یا تخفیف مستقیم روی یک بسته. ارقام نمونه‌اند.</p>
      </div>
      <Tabs v-if="isDesktop" v-model:active="tab" :items="[...fx.tabsTop]" />
      <Button v-else-if="!formOpen" variant="primary" size="md" icon="plus" @click="formOpen = true">کد جدید</Button>
    </div>
    <Tabs v-if="!isDesktop" v-model:active="tab" :items="[...fx.tabsTop]" />

    <div class="dsc__grid">
      <section class="dsc__list" aria-label="کدهای تخفیف">
        <FilterBar v-model:chips="chips" v-model:query="query" search="جست‌وجوی کد" />
        <div v-if="isDesktop" class="dsc__scroll" tabindex="0" role="region" aria-label="جدول کدهای تخفیف، با اسکرول افقی">
          <table class="dsc__table">
            <thead>
              <tr>
                <th class="dsc__th" scope="col">کد</th>
                <th class="dsc__th" scope="col">مقدار</th>
                <th class="dsc__th" scope="col">شرط</th>
                <th class="dsc__th" scope="col">استفاده</th>
                <th class="dsc__th" scope="col">وضعیت</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in fx.codes" :key="c.code" :class="{ 'is-sel': c.sel }">
                <td class="dsc__td">
                  <bdi class="bx-id dsc__code">{{ c.code }}</bdi>
                  <div class="dsc__range">{{ c.range }}</div>
                </td>
                <td class="dsc__td dsc__td--value">{{ c.value }}</td>
                <td class="dsc__td dsc__td--muted">{{ c.rule }}</td>
                <td class="dsc__td dsc__td--muted">{{ c.used }}</td>
                <td class="dsc__td"><StatusChip :tone="c.tone" size="sm">{{ c.state }}</StatusChip></td>
              </tr>
            </tbody>
          </table>
        </div>
        <template v-else>
          <div v-for="c in fx.codes" :key="c.code" class="dsc__item">
            <div class="dsc__item-top">
              <bdi class="bx-id dsc__item-code">{{ c.code }}</bdi>
              <StatusChip :tone="c.tone" size="sm">{{ c.state }}</StatusChip>
            </div>
            <b class="dsc__item-value">{{ c.value }}</b>
            <span class="dsc__item-rule">{{ c.rule }}، {{ c.range }}</span>
            <span class="dsc__item-used">استفاده: {{ c.used }}</span>
          </div>
        </template>
      </section>

      <form v-if="isDesktop || formOpen" class="dsc__form" aria-labelledby="dsc-new" novalidate @submit.prevent="create">
        <div class="dsc__form-head">
          <h2 id="dsc-new" class="dsc__h2">کد جدید</h2>
          <Switch v-model:checked="form.active" label="فعال" />
        </div>
        <TextField v-model:value="form.code" label="کد" dir="ltr" help="حروف لاتین و عدد" :error="codeError" />
        <SegmentedControl v-model:value="form.kind" label="نوع تخفیف" :options="[...fx.kinds]" />
        <div class="dsc__pair">
          <TextField v-model:value="form.amount" label="مقدار" :suffix="form.kind === 'percent' ? fx.form.amountSuffix : 'تومان'" />
          <TextField v-model:value="form.cap" label="سقف تخفیف" suffix="تومان" />
        </div>
        <TextField v-model:value="form.minCart" label="حداقل مبلغ سبد" suffix="تومان" />
        <Select v-model:value="form.scope" label="اعمال روی" :options="[...fx.scopes]" />
        <div class="dsc__pair">
          <TextField v-model:value="form.start" label="شروع" />
          <TextField v-model:value="form.end" label="پایان" />
        </div>
        <Checkbox v-model:checked="form.oncePerCustomer" label="هر مشتری فقط یک بار" />
        <Checkbox v-model:checked="form.stackOnSale" label="روی بسته‌های تخفیف‌دار هم اعمال شود" />
        <TextField v-model:value="form.totalUses" label="سقف کل استفاده" suffix="بار" />
        <span class="dsc__note">سقف‌های احراز با مبلغ بعد از تخفیف سنجیده می‌شوند. منتظر تأیید فنی.</span>
        <Button variant="primary" block icon="check" :loading="saving" @click="create">ساخت کد تخفیف</Button>
      </form>
    </div>
    <span v-if="!isDesktop && !formOpen" class="dsc__note dsc__note--center">سقف‌های احراز با مبلغ بعد از تخفیف سنجیده می‌شوند. منتظر تأیید فنی.</span>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.dsc__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.dsc__titles {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.dsc__h1 {
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
.dsc__lead {
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.dsc__grid,
.dsc__list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.dsc__item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
}
.dsc__item-top {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dsc__item-code {
  font-size: 14px;
  font-weight: 800;
  flex-grow: 1;
  text-align: end; /* LTR phone/code block: the visual right */
}
.dsc__item-value {
  font-size: 13px;
  font-weight: 800;
}
.dsc__item-rule {
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-2);
}
.dsc__item-used {
  font-size: 11.5px;
  color: var(--fg-3);
}
.dsc__form {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.dsc__form-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dsc__h2 {
  font-size: 16px;
  line-height: 26px;
  font-weight: 800;
}
.dsc__pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.dsc__note {
  font-size: 11.5px;
  line-height: 18px;
  color: var(--fg-3);
}
.dsc__note--center {
  text-align: center;
}
.dsc__scroll {
  overflow-x: auto;
}
.dsc__table {
  width: 100%;
  min-width: 640px;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
  line-height: 20px;
}
.dsc__th {
  text-align: start;
  padding: 8px 12px;
  background: var(--surface-2);
  color: var(--fg-2);
  font-size: 12px;
  font-weight: 800;
}
.dsc__th:first-child {
  border-radius: 0 10px 10px 0;
}
.dsc__th:last-child {
  border-radius: 10px 0 0 10px;
}
.dsc__td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--line);
}
.is-sel {
  background: var(--brand-soft);
}
.dsc__code,
.dsc__td--value {
  font-weight: 800;
}
.dsc__range {
  font-size: 11.5px;
  color: var(--fg-3);
}
.dsc__td--muted {
  color: var(--fg-2);
}

@media (min-width: 1200px) {
  .dsc__head {
    align-items: flex-end;
    gap: 16px;
    flex-wrap: wrap;
  }
  .dsc__h1 {
    font-size: 24px;
    line-height: 36px;
  }
  .dsc__grid {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(300px, 1fr);
    gap: 16px;
    align-items: start;
  }
  .dsc__list {
    gap: 10px;
    padding: 16px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 20px;
  }
}
</style>
