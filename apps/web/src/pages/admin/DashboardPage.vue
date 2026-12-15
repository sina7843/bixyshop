<script setup lang="ts">
// s5-admin-dashboard: admin dashboard (stage5/DashMobile.dc.html, stage5/Main.dc.html).
import { computed, ref, watchEffect } from 'vue'
import { RouterLink } from 'vue-router'
import PageState from '@/components/PageState.vue'
import { FulfillmentChip, Icon, Notice, PaymentChip, SegmentedControl, StatCard, formatToman } from '@/ds'
import { useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-dashboard').default>('s5-admin-dashboard')
const view = computed(() => (fx.value ? (isDesktop.value ? fx.value.desktop : fx.value.mobile) : null))

// API: GET /admin/dashboard?range=... will reload the figures; until then the range only switches local state.
const range = ref<string>()
watchEffect(() => (range.value ??= fx.value?.range))
</script>

<template>
  <main v-if="fx && view" class="adm-page">
    <div class="dash-head">
      <div class="dash-head__text">
        <h1>داشبورد</h1>
        <p>{{ view.subtitle }}</p>
      </div>
      <SegmentedControl v-model:value="range" size="sm" label="بازه زمانی" :options="fx.ranges" />
    </div>

    <Notice tone="warn" :title="fx.noticeTitle">{{ view.noticeText }}</Notice>

    <div class="dash-stats">
      <StatCard v-for="s in view.stats" :key="s.label" :icon="s.icon" :tone="(s.tone as 'brand' | 'ok' | 'warn' | 'err')" :label="s.label" :value="s.value" :hint="s.hint" />
    </div>

    <div class="dash-mid">
      <section class="dash-card dash-tasks" aria-labelledby="dash-tasks-h">
        <h2 id="dash-tasks-h">کارهای منتظر</h2>
        <RouterLink v-for="t in fx.tasks" :key="t.label" :to="t.to" class="dash-task">
          <span class="dash-task__icon"><Icon :name="t.icon" :size="18" /></span>
          <span class="dash-task__label">{{ t.label }}</span>
          <b>{{ t.count }}</b>
          <Icon name="chevron-left" :size="18" />
        </RouterLink>
      </section>

      <section class="dash-card dash-chart" aria-labelledby="dash-chart-h">
        <div class="dash-chart__head">
          <h2 id="dash-chart-h">فروش ۷ روز اخیر</h2>
          <span>{{ fx.chartUnit }}</span>
        </div>
        <div class="dash-bars">
          <div v-for="d in fx.days" :key="d.l" class="dash-bar">
            <span class="dash-bar__v">{{ d.v }}</span>
            <div :class="['dash-bar__fill', { 'is-today': d.today }]" :style="{ height: d.h }"></div>
            <span class="dash-bar__l">{{ d.l }}</span>
          </div>
        </div>
      </section>
    </div>

    <section class="dash-recent" aria-labelledby="dash-recent-h">
      <div class="dash-recent__head">
        <h2 id="dash-recent-h">آخرین سفارش‌ها</h2>
        <RouterLink to="/admin/orders" class="dash-all">{{ isDesktop ? 'همه سفارش‌ها' : 'همه' }}</RouterLink>
      </div>

      <div v-if="isDesktop" class="dash-table" tabindex="0" role="region" aria-label="جدول، با اسکرول افقی">
        <table>
          <thead>
            <tr>
              <th scope="col">سفارش</th>
              <th scope="col">مشتری</th>
              <th scope="col">اقلام</th>
              <th scope="col">مبلغ (تومان)</th>
              <th scope="col">پرداخت</th>
              <th scope="col">انجام</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in view.recent" :key="r.id">
              <td>
                <RouterLink :to="`/admin/orders/${r.id}`" class="dash-table__id"><bdi class="bx-id">#{{ r.id }}</bdi></RouterLink>
                <div class="dash-table__ago">{{ r.ago }}</div>
              </td>
              <td><bdi class="bx-id">{{ r.phone }}</bdi></td>
              <td class="dash-table__items">{{ r.items }}</td>
              <td class="dash-table__total">{{ formatToman(r.total) }}</td>
              <td><PaymentChip :status="r.payment" size="sm" /></td>
              <td><FulfillmentChip v-if="r.ful" :status="r.ful" size="sm" /></td>
            </tr>
          </tbody>
        </table>
      </div>

      <template v-else>
        <RouterLink v-for="r in view.recent" :key="r.id" :to="`/admin/orders/${r.id}`" class="dash-order">
          <div class="dash-order__top">
            <b><bdi class="bx-id">#{{ r.id }}</bdi></b>
            <span>{{ r.ago }}</span>
          </div>
          <span class="dash-order__items">{{ r.items }}</span>
          <div class="dash-order__foot">
            <b>{{ formatToman(r.total) }} <span>تومان</span></b>
            <PaymentChip :status="r.payment" size="sm" />
            <FulfillmentChip v-if="r.ful" :status="r.ful" size="sm" />
          </div>
        </RouterLink>
      </template>
    </section>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
h1,
h2,
p {
  margin: 0;
}

.dash-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.dash-head__text {
  display: flex;
  flex-direction: column;
}
.dash-head h1 {
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
.dash-head p {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}

.dash-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.dash-mid {
  display: contents;
}

.dash-card {
  display: flex;
  flex-direction: column;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
}
.dash-card h2,
.dash-recent h2 {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}

.dash-tasks {
  gap: 6px;
}
.dash-tasks h2 {
  margin-bottom: 4px;
}
.dash-task {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 4px 10px;
  border-radius: 12px;
  color: var(--fg);
  text-decoration: none;
  background: var(--surface-2);
}
.dash-task__icon {
  display: contents;
}
.dash-task__label {
  flex-grow: 1;
  font-size: 13px;
  line-height: 20px;
  font-weight: 700;
}
.dash-task b {
  font-size: 14px;
  font-weight: 900;
}

.dash-chart {
  gap: 10px;
}
.dash-chart__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.dash-chart__head span {
  font-size: 11.5px;
  color: var(--fg-3);
}
.dash-bars {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
  align-items: end;
  height: 130px;
}
.dash-bar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  height: 100%;
  justify-content: flex-end;
}
.dash-bar__v {
  font-size: 11px;
  font-weight: 800;
  color: var(--fg-2);
}
.dash-bar__fill {
  width: 100%;
  border-radius: 6px 6px 3px 3px;
  background: var(--surface-3);
}
.dash-bar__fill.is-today {
  background: var(--brand);
}
.dash-bar__l {
  font-size: 11px;
  color: var(--fg-3);
}

.dash-recent {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dash-recent__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dash-all {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-size: 13px;
  font-weight: 700;
  color: var(--brand-fg);
  text-decoration: none;
}

.dash-order {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  color: var(--fg);
  text-decoration: none;
}
.dash-order__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dash-order__top b {
  font-size: 14px;
  font-weight: 800;
}
.dash-order__top span {
  font-size: 11.5px;
  color: var(--fg-3);
}
.dash-order__items {
  font-size: 12.5px;
  line-height: 20px;
  color: var(--fg-2);
}
.dash-order__foot {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.dash-order__foot b {
  font-size: 13px;
  font-weight: 800;
  margin-inline-end: auto;
}
.dash-order__foot b span {
  font-size: 11px;
  font-weight: 500;
  color: var(--fg-3);
}

@media (min-width: 1200px) {
  .dash-head {
    align-items: flex-end;
    gap: 16px;
    flex-wrap: wrap;
  }
  .dash-head__text {
    gap: 2px;
  }
  .dash-head h1 {
    font-size: 24px;
    line-height: 36px;
  }
  .dash-head p {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }

  .dash-stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }

  .dash-mid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
    gap: 16px;
    align-items: stretch;
  }

  .dash-card,
  .dash-recent {
    padding: 16px;
  }
  .dash-card h2,
  .dash-recent h2 {
    font-size: 16px;
    line-height: 26px;
  }

  .dash-task {
    padding: 6px 10px;
  }
  .dash-task__icon {
    width: 32px;
    height: 32px;
    border-radius: 10px;
    background: var(--surface);
    color: var(--fg-2);
    display: grid;
    place-items: center;
    flex: none;
  }

  .dash-chart {
    gap: 12px;
  }
  .dash-chart__head span {
    font-size: 12px;
  }
  .dash-bars {
    flex-grow: 1;
    gap: 10px;
    height: auto;
    min-height: 170px;
  }
  .dash-bar {
    gap: 6px;
  }
  .dash-bar__v,
  .dash-bar__l {
    font-size: 11.5px;
  }
  .dash-bar__fill {
    max-width: 36px;
    border-radius: 8px 8px 4px 4px;
  }

  .dash-recent {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 20px;
  }
  .dash-all {
    display: inline;
    min-height: 0;
  }

  .dash-table {
    overflow-x: auto;
  }
  .dash-table table {
    width: 100%;
    min-width: 860px;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 13px;
    line-height: 20px;
  }
  .dash-table th {
    text-align: start;
    padding: 8px 12px;
    background: var(--surface-2);
    color: var(--fg-2);
    font-size: 12px;
    font-weight: 800;
  }
  .dash-table th:first-child {
    border-radius: 0 10px 10px 0;
  }
  .dash-table th:last-child {
    border-radius: 10px 0 0 10px;
  }
  .dash-table td {
    padding: 10px 12px;
    border-bottom: 1px solid var(--line);
  }
  .dash-table__id {
    color: var(--brand-fg);
    font-weight: 800;
    text-decoration: none;
  }
  .dash-table__ago {
    font-size: 11.5px;
    color: var(--fg-3);
  }
  .dash-table__items {
    color: var(--fg-2);
  }
  .dash-table__total {
    font-weight: 800;
  }
}
</style>
