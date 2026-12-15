<script setup lang="ts">
// s5-admin-rates: rates and margin groups (stage5/RatesMobile.dc.html, stage5/RatesDesktop.dc.html). Requirement A05.
import { ref, watchEffect } from 'vue'
import PageState from '@/components/PageState.vue'
import { Button, Icon, KeyValueList, Select, StatusChip, Switch, formatToman } from '@/ds'
import { useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { copied, notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-rates').default>('s5-admin-rates')

// Local edit state, seeded once from the screen data.
const manual = ref<boolean[]>()
const groupOn = ref<boolean[]>()
const order = ref<string>()
const pack = ref<string>()
watchEffect(() => {
  if (!fx.value) return
  manual.value ??= fx.value.sources.map((s) => s.manual)
  groupOn.value ??= fx.value.groups.map((g) => g.on)
  order.value ??= fx.value.order
  pack.value ??= fx.value.pack
})

const saving = ref(false)
function save() {
  // API: PUT /admin/rates (manual flags, group states, combined-margin order); the server recalculates prices.
  notConnected('RatesPage:save')
}
const refreshing = ref<number | null>(null)
function refresh(i: number) {
  // API: POST /admin/rates/sources/:id/refresh reloads this rate from the rate service.
  notConnected('RatesPage:refresh')
}
// API: GET /admin/rates/preview?package=... returns the calculation rows and sale price; no money maths in the browser.
</script>

<template>
  <main v-if="fx && manual && groupOn" class="adm-page">
    <div class="rt-head">
      <div class="rt-head__text">
        <h1>نرخ و سود</h1>
        <p v-if="isDesktop">قیمت فروش بسته = مقدار × نرخ گروه + سود گروه، بدون گرد کردن. ترتیب سود و تخفیف: منتظر تأیید فنی. ارقام نمونه‌اند.</p>
        <p v-else>قیمت = مقدار × نرخ گروه + سود گروه، بدون گرد کردن. ارقام نمونه‌اند.</p>
      </div>
      <Button v-if="isDesktop" variant="primary" size="sm" icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
    </div>

    <div class="rt-sources">
      <section v-for="(s, i) in fx.sources" :key="s.name" class="rt-card rt-source" :aria-label="s.name">
        <div class="rt-row">
          <b class="rt-source__name" dir="auto">{{ s.name }}</b>
          <StatusChip :tone="s.tone" size="sm" :icon="s.icon">{{ s.state }}</StatusChip>
        </div>
        <template v-if="isDesktop">
          <b class="rt-source__value">{{ s.value }} <span>{{ s.unit }}</span></b>
          <Switch v-model:checked="manual[i]" label="نرخ دستی" :description="s.manualNote" />
          <Button variant="ghost" size="sm" icon="refresh" :loading="refreshing === i" @click="refresh(i)">به‌روزرسانی از سرویس</Button>
        </template>
        <div v-else class="rt-row">
          <b class="rt-source__value">{{ s.value }} <span>{{ s.unit }}</span></b>
          <Switch v-model:checked="manual[i]" label="دستی" :aria-label="`نرخ دستی ${s.name}`" />
        </div>
      </section>
    </div>

    <div class="rt-mid">
      <section class="rt-card rt-groups" aria-labelledby="rt-groups-h">
        <div class="rt-row">
          <h2 id="rt-groups-h">گروه‌های سود</h2>
          <!-- API: POST /admin/rates/groups opens the new-group form (not designed yet). -->
          <Button @click="notConnected('RatesPage:گروه جدید')" variant="ghost" :size="isDesktop ? 'sm' : 'md'" icon="plus">گروه جدید</Button>
        </div>

        <div v-if="isDesktop" class="rt-table" tabindex="0" role="region" aria-label="جدول گروه‌های سود، با اسکرول افقی">
          <table>
            <thead>
              <tr>
                <th scope="col">گروه</th>
                <th scope="col">نوع سود</th>
                <th scope="col">مقدار</th>
                <th scope="col">بسته‌ها</th>
                <th scope="col">فعال</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(g, i) in fx.groups" :key="g.name">
                <td>
                  <b>{{ g.name }}</b>
                  <div class="rt-table__note">{{ g.note }}</div>
                </td>
                <td class="rt-table__dim">{{ g.kind }}</td>
                <td class="rt-table__val">{{ g.value }}</td>
                <td class="rt-table__dim">{{ g.count }}</td>
                <td><Switch v-model:checked="groupOn[i]" :aria-label="`فعال بودن گروه ${g.name}`" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <template v-else>
          <div v-for="(g, i) in fx.groups" :key="g.name" class="rt-group">
            <span class="rt-group__text">
              <b>{{ g.name }}، {{ g.value }}</b>
              <small>{{ g.kind }}، {{ g.count }}</small>
            </span>
            <Switch v-model:checked="groupOn[i]" :aria-label="`فعال بودن گروه ${g.name}`" />
          </div>
        </template>

        <div class="rt-groups__foot">
          <div class="rt-info"><Icon name="info" :size="18" /><span>قیمت گرد نمی‌شود؛ قیمت فروش همان عدد محاسبه‌شده است.</span></div>
          <Select v-if="isDesktop" v-model:value="order" label="ترتیب سود و تخفیف" :options="[...fx.orders]" help="منتظر تأیید فنی" />
        </div>
      </section>

      <section class="rt-card rt-preview" aria-labelledby="rt-preview-h">
        <h2 id="rt-preview-h">پیش‌نمایش قیمت</h2>
        <Select v-model:value="pack" label="بسته" :options="[...fx.packs]" />
        <KeyValueList @copy="copied" :items="[...fx.calc]" />
        <div class="rt-sale">
          <span>قیمت فروش</span>
          <b>{{ formatToman(fx.salePrice) }} <span>تومان</span></b>
        </div>
        <span v-if="isDesktop" class="rt-preview__note">اگر قیمت بسته‌ای که در سبد مشتری است عوض شود، پیش از پرداخت «قیمت به‌روز شد» به او نشان داده می‌شود.</span>
      </section>
    </div>

    <section v-if="isDesktop" class="rt-card rt-log" aria-labelledby="rt-log-h">
      <h2 id="rt-log-h">آخرین تغییرها</h2>
      <div v-for="l in fx.log" :key="l.text" class="rt-log__row">
        <Icon :name="l.icon" :size="18" />
        <span class="rt-log__text">{{ l.text }}</span>
        <span class="rt-log__meta">{{ l.meta }}</span>
      </div>
    </section>

    <Button v-if="!isDesktop" variant="primary" size="lg" block icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
h1 {
  margin: 0;
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
h2 {
  margin: 0;
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.rt-head,
.rt-head__text {
  display: flex;
  flex-direction: column;
}
.rt-head p {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.rt-sources,
.rt-mid {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.rt-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.rt-preview {
  gap: 10px;
}
.rt-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.rt-source__name {
  font-size: 14px;
  font-weight: 800;
}
.rt-source__value {
  font-size: 18px;
  font-weight: 900;
}
.rt-source__value span {
  font-size: 11px;
  font-weight: 500;
  color: var(--fg-3);
}
.rt-group {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}
.rt-group__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
}
.rt-group__text b {
  font-size: 13.5px;
  font-weight: 800;
}
.rt-group__text small {
  font-size: 11.5px;
  color: var(--fg-3);
}
.rt-info {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--surface-2);
  font-size: 12.5px;
  line-height: 20px;
  color: var(--fg-2);
}
.rt-sale {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 12px;
  border-radius: 14px;
  background: var(--brand-soft);
}
.rt-sale > span {
  font-size: 13px;
  font-weight: 700;
  color: var(--brand-fg);
}
.rt-sale b {
  font-size: 18px;
  font-weight: 900;
}
.rt-sale b span {
  font-size: 11px;
  font-weight: 500;
  color: var(--fg-3);
}

@media (min-width: 1200px) {
  h1 {
    font-size: 24px;
    line-height: 36px;
  }
  h2 {
    font-size: 16px;
    line-height: 26px;
  }
  .rt-head {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
  }
  .rt-head__text {
    gap: 2px;
  }
  .rt-head p {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }
  .rt-sources {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
  }
  .rt-mid {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }
  .rt-card {
    gap: 10px;
    padding: 16px;
    border-radius: 20px;
  }
  .rt-log {
    gap: 8px;
  }
  .rt-source__name {
    font-size: 15px;
    line-height: 24px;
  }
  .rt-source__value {
    font-size: 22px;
    line-height: 34px;
  }
  .rt-source__value span {
    font-size: 12px;
  }
  .rt-table {
    overflow-x: auto;
  }
  .rt-table table {
    width: 100%;
    min-width: 560px;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 13px;
    line-height: 20px;
  }
  .rt-table th {
    text-align: start;
    padding: 8px 12px;
    background: var(--surface-2);
    color: var(--fg-2);
    font-size: 12px;
    font-weight: 800;
  }
  .rt-table th:first-child {
    border-radius: 0 10px 10px 0;
  }
  .rt-table th:last-child {
    border-radius: 10px 0 0 10px;
  }
  .rt-table td {
    padding: 10px 12px;
    border-bottom: 1px solid var(--line);
  }
  .rt-table td b,
  .rt-table__val {
    font-weight: 800;
  }
  .rt-table__note {
    font-size: 11.5px;
    color: var(--fg-3);
  }
  .rt-table__dim {
    color: var(--fg-2);
  }
  .rt-groups__foot {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .rt-sale b {
    font-size: 20px;
  }
  .rt-sale b span {
    font-size: 12px;
  }
  .rt-preview__note {
    font-size: 11.5px;
    line-height: 18px;
    color: var(--fg-3);
  }
  .rt-log__row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
    font-size: 13px;
  }
  .rt-log__text {
    flex-grow: 1;
  }
  .rt-log__meta {
    font-size: 12px;
    color: var(--fg-3);
  }
}
</style>
