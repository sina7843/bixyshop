<script setup lang="ts">
import { reactive, ref, watchEffect } from 'vue'
import { Button, Icon, KeyValueList, Notice, StatusChip, Switch } from '@/ds'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { copied, notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-modules').default>('s5-admin-modules')

// Local on/off state per module name, seeded from the loaded data.
const on = reactive<Record<string, boolean>>({})
watchEffect(() => {
  if (fx.value) for (const m of [...fx.value.future, ...fx.value.active]) on[m.name] ??= m.on
})

// C8: a module whose rules are not defined yet cannot be switched on (the server keeps it off too).
const rulesDefined = (rules: { value: string }[]) => rules.every((r) => r.value !== 'تعریف نشده')

const saving = ref(false)
function save() {
  // API: PUT /admin/settings/modules (on/off per module); the server keeps modules without rules off
  notConnected('ModulesPage:save')
}
</script>

<template>
  <main v-if="fx" class="adm-page">
    <div class="mod-head">
      <div class="mod-head__text">
        <h1>ماژول‌ها</h1>
        <p v-if="isDesktop">هر ماژول را روشن یا خاموش کنید. ماژولی که قواعدش هنوز تعریف نشده، خاموش می‌ماند و به مشتری چیزی نشان نمی‌دهد.</p>
        <p v-else>ماژولی که قواعدش تعریف نشده، خاموش می‌ماند.</p>
      </div>
      <Button v-if="isDesktop" variant="primary" size="sm" icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
    </div>

    <div class="mod-grid">
      <section v-for="f in fx.future" :key="f.name" class="mod-card">
        <div class="mod-card__top">
          <span class="mod-card__icon"><Icon :name="f.icon" :size="isDesktop ? 22 : 18" /></span>
          <div class="mod-card__text">
            <b>{{ f.name }}</b>
            <span>{{ f.desc }}</span>
          </div>
          <Switch
            v-model:checked="on[f.name]"
            :aria-label="`روشن بودن ${f.name}`"
            :disabled="!rulesDefined(f.rules)"
            :aria-describedby="rulesDefined(f.rules) ? undefined : `mod-reason-${f.icon}`"
          />
        </div>
        <div class="mod-card__chips">
          <StatusChip v-if="on[f.name]" tone="ok" size="sm" icon="check-circle">روشن</StatusChip>
          <StatusChip v-else tone="neutral" size="sm" icon="x-circle">خاموش</StatusChip>
          <StatusChip v-if="!rulesDefined(f.rules)" tone="warn" size="sm" icon="clock">قواعد تعریف نشده</StatusChip>
        </div>
        <span v-if="!rulesDefined(f.rules)" :id="`mod-reason-${f.icon}`" class="mod-card__reason">قواعد این بخش هنوز تعریف نشده است.</span>
        <KeyValueList @copy="copied" v-if="isDesktop" :items="f.rules" />
        <span class="mod-card__note">{{ f.note }}</span>
      </section>
    </div>

    <section class="mod-active">
      <h2>ماژول‌های فعال</h2>
      <div v-for="a in fx.active" :key="a.name" class="mod-row">
        <span v-if="isDesktop" class="mod-row__icon"><Icon :name="a.icon" :size="18" /></span>
        <span class="mod-row__text">
          <b>{{ a.name }}</b>
          <small>{{ a.desc }}</small>
        </span>
        <Switch v-model:checked="on[a.name]" :aria-label="`روشن بودن ${a.name}`" />
      </div>
    </section>

    <Notice v-if="isDesktop" tone="info" title="سطح وفاداری با سطح احراز یکی نیست">سطح احراز برای سقف خرید است و سطح وفاداری برای پاداش. کیف پول هم جداست و هیچ‌کدام آن را تغییر نمی‌دهند.</Notice>
    <template v-else>
      <Notice tone="info" title="وفاداری با احراز یکی نیست">سطح احراز برای سقف خرید است و سطح وفاداری برای پاداش.</Notice>
      <Button variant="primary" size="lg" block icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
    </template>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.mod-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.mod-head__text {
  display: flex;
  flex-direction: column;
}
.mod-head h1 {
  font-size: 20px;
  line-height: 32px;
  font-weight: 900;
}
.mod-head p {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}

.mod-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.mod-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.mod-card__top {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.mod-card__icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--surface-2);
  color: var(--fg-2);
  flex: none;
}
.mod-card__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.mod-card__text b {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.mod-card__text span {
  font-size: 12px;
  line-height: 19px;
  color: var(--fg-2);
}
.mod-card__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.mod-card__note {
  font-size: 11.5px;
  line-height: 18px;
  color: var(--fg-3);
}

.mod-active {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.mod-active h2 {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
  margin-bottom: 4px;
}
.mod-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.mod-row__icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  background: var(--brand-soft);
  color: var(--brand-fg);
  flex: none;
}
.mod-row__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-width: 0;
}
.mod-row__text b {
  font-size: 13.5px;
  font-weight: 800;
}
.mod-row__text small {
  font-size: 11.5px;
  color: var(--fg-3);
}

@media (min-width: 1200px) {
  .mod-head__text {
    gap: 2px;
  }
  .mod-head h1 {
    font-size: 24px;
    line-height: 36px;
  }
  .mod-head p {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }
  .mod-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }
  .mod-card {
    gap: 12px;
    padding: 18px;
    border-radius: 20px;
  }
  .mod-card__top {
    gap: 12px;
  }
  .mod-card__icon {
    width: 44px;
    height: 44px;
    border-radius: 14px;
  }
  .mod-card__text b {
    font-size: 16px;
    line-height: 26px;
  }
  .mod-card__text span {
    font-size: 12.5px;
    line-height: 20px;
  }
  .mod-active {
    gap: 4px;
    padding: 16px;
    border-radius: 20px;
  }
  .mod-active h2 {
    font-size: 16px;
    line-height: 26px;
  }
  .mod-row {
    gap: 12px;
  }
  .mod-row__text b {
    font-size: 14px;
  }
  .mod-row__text small {
    font-size: 12px;
  }
}
.mod-card__reason { font-size: 12.5px; line-height: 20px; color: var(--fg-2); }
</style>
