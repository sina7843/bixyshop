<script setup lang="ts">
// F-UI-08 (b): new package of a game, own page (more than 5 fields). Price mode «از دلار» (V-01) or «ثابت».
// Review: /admin/products/pubg/packages/new?fixture=design (&state=sample fills the 325 یوسی sample).
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Breadcrumb, Button, Icon, SegmentedControl, Select, Switch, TextField, formatToman } from '@/ds'
import PageState from '@/components/PageState.vue'
import { fixturesOn, useScreen } from '@/fixtures'
import { toLatinDigits } from '@bixyshop/shared'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-products').default>('s5-admin-products')
const route = useRoute()

const gameName = computed(() => fx.value?.gameOptions.find((g) => g.value === route.params.gameId)?.label ?? fx.value?.game.name ?? '')
const crumbs = computed(() => [{ label: 'بازی‌ها و بسته‌ها', to: { name: 'admin-products' } }, gameName.value, 'بسته تازه'])

const MODES = ['از دلار', 'ثابت']
const TAGS = ['بدون برچسب', 'پرفروش', 'جدید']
const form = ref({ amount: '', mode: 'از دلار', usd: '', dollar: '', percent: '', fixed: '', price: '', tag: 'بدون برچسب', note: '', on: true })
watch(
  fx,
  (d) => {
    if (!d) return
    form.value.dollar ||= d.dollars[1]?.name ?? ''
    if (fixturesOn && route.query.state === 'sample') Object.assign(form.value, { amount: '325', usd: '4.99', percent: '10', fixed: '0' })
  },
  { immediate: true },
)

const latin = (s: string) => toLatinDigits(s.trim())
const usdOk = computed(() => /^\d+(\.\d{1,2})?$/.test(latin(form.value.usd)))
const percentOk = computed(() => /^(\d+(\.\d{1,2})?)?$/.test(latin(form.value.percent)))
const fixedOk = computed(() => /^\d*$/.test(latin(form.value.fixed)))
const priceOk = computed(() => /^\d+$/.test(latin(form.value.price)))

// ponytail: display-only preview of the V-01 formula (USD × dollar × (1 + percent) + fixed) in exact integers; the
// server computes and stores the real price (BIXY-03 preview endpoint replaces this). A non-whole result is never rounded.
const today = computed<bigint | 'fraction' | null>(() => {
  const rate = fx.value?.dollars.find((d) => d.name === form.value.dollar)?.rate
  if (!rate || !usdOk.value || !percentOk.value || !fixedOk.value) return null
  const [whole = '0', frac = ''] = latin(form.value.usd).split('.')
  const cents = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'))
  const [pw = '0', pf = ''] = (latin(form.value.percent) || '0').split('.')
  const bp = BigInt(pw) * 100n + BigInt(pf.padEnd(2, '0'))
  const scaled = cents * BigInt(rate) * (10000n + bp)
  if (scaled % 1_000_000n !== 0n) return 'fraction'
  return scaled / 1_000_000n + BigInt(latin(form.value.fixed) || '0')
})

const errors = ref<Record<string, string | undefined>>({})
function save() {
  const f = form.value
  const fromDollar = f.mode === 'از دلار'
  errors.value = {
    amount: f.amount.trim() ? undefined : 'مقدار بسته را بنویسید.',
    usd: !fromDollar || usdOk.value ? undefined : 'قیمت دلاری را با حداکثر دو رقم اعشار بنویسید.',
    percent: !fromDollar || percentOk.value ? undefined : 'درصد را با عدد بنویسید.',
    fixed: !fromDollar || fixedOk.value ? undefined : 'سود ثابت را به تومان و بدون اعشار بنویسید.',
    price: fromDollar || priceOk.value ? undefined : 'قیمت را به تومان و بدون اعشار بنویسید.',
  }
  if (Object.values(errors.value).some(Boolean)) return
  // API: POST /admin/products/:gameId/packages (docs/stage-notes/BIXY-02.md, price fields BIXY-03)
  notConnected('PackageFormPage:ذخیره بسته')
}
</script>

<template>
  <!-- DESIGN REVIEW NEEDED: F-UI-08 (b) package -->
  <main v-if="fx" class="adm-page pk">
    <div class="pk__head">
      <Breadcrumb :items="crumbs" />
      <h1 class="pk__h1">بسته تازه، <bdi dir="auto">{{ gameName }}</bdi></h1>
    </div>

    <section class="pk__card" aria-label="بسته">
      <TextField v-model:value="form.amount" label="مقدار" dir="ltr" required placeholder="325" :error="errors.amount" />
      <div class="pk__field">
        <span class="pk__label" aria-hidden="true">روش قیمت</span>
        <SegmentedControl v-model:value="form.mode" :options="MODES" label="روش قیمت" />
      </div>

      <template v-if="form.mode === 'از دلار'">
        <div class="pk__pair">
          <TextField v-model:value="form.usd" label="قیمت دلاری" dir="ltr" prefix="$" required placeholder="4.99" :error="errors.usd" :input-props="{ inputmode: 'decimal', autocomplete: 'off' }" />
          <Select v-model:value="form.dollar" label="دلار" :options="fx.dollars.map((d) => d.name)" />
        </div>
        <div class="pk__pair">
          <TextField v-model:value="form.percent" label="درصد سود" dir="ltr" suffix="٪" placeholder="10" :error="errors.percent" :input-props="{ inputmode: 'decimal', autocomplete: 'off' }" />
          <TextField v-model:value="form.fixed" label="سود ثابت (تومان)" dir="ltr" placeholder="0" :error="errors.fixed" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />
        </div>
        <div class="pk__live" aria-live="polite">
          <b v-if="typeof today === 'bigint'">قیمت فروش امروز: {{ formatToman(today) }} تومان</b>
          <b v-else-if="today === 'fraction'">قیمت فروش امروز بعد از ذخیره حساب می‌شود.</b>
          <b v-else>قیمت فروش امروز: —</b>
          <span>با تغییر نرخ {{ form.dollar }}، این قیمت هم عوض می‌شود.</span>
        </div>
      </template>
      <TextField v-else v-model:value="form.price" label="قیمت فروش (تومان)" dir="ltr" required :error="errors.price" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />

      <div class="pk__pair">
        <Select v-model:value="form.tag" label="برچسب" :options="TAGS" />
        <TextField v-model:value="form.note" label="توضیح کوتاه" placeholder="ورود به اکانت" help="حداکثر دو کلمه، مثل «ورود به اکانت»." :input-props="{ maxlength: 24 }" />
      </div>

      <div class="pk__field">
        <span class="pk__label">تصویر بسته</span>
        <button type="button" class="pk__drop" @click="notConnected('PackageFormPage:upload')">
          <Icon name="upload" :size="22" />
          <b>انتخاب تصویر</b>
          <span>اختیاری؛ فقط در پنل مدیریت دیده می‌شود.</span>
        </button>
      </div>
      <Switch v-model:checked="form.on" label="موجود" description="خاموش: بسته «ناموجود» نمایش داده می‌شود." />
    </section>

    <div class="pk__actions">
      <Button variant="primary" :block="!isDesktop" icon="check" @click="save">ذخیره بسته</Button>
      <Button variant="ghost" :block="!isDesktop" :to="{ name: 'admin-products' }">انصراف</Button>
    </div>
  </main>
  <PageState v-else :state="screen" @retry="retry" />
</template>

<style scoped>
.pk__head { display: flex; flex-direction: column; gap: var(--space-1); }
.pk__h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.pk__card { display: flex; flex-direction: column; gap: var(--space-3); max-width: 720px; padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.pk__pair { display: grid; gap: var(--space-3); }
.pk__field { display: flex; flex-direction: column; gap: 6px; }
.pk__label { font-size: 13px; line-height: 20px; font-weight: 700; }
.pk__live { display: flex; flex-direction: column; gap: 2px; padding: 12px; border-radius: 14px; background: var(--brand-soft); font-size: 13px; line-height: 22px; }
.pk__live span { font-size: 12px; color: var(--fg-2); }
.pk__drop { display: flex; flex-direction: column; align-items: center; gap: 6px; min-height: 44px; padding: 20px; border: 1.5px dashed var(--line-strong); border-radius: 14px; background: var(--surface-2); color: var(--fg-2); font: inherit; font-size: 12px; cursor: pointer; }
.pk__drop b { color: var(--brand-fg); }
.pk__drop span { color: var(--fg-3); }
.pk__actions { display: flex; flex-wrap: wrap; gap: var(--space-2); max-width: 720px; }

@media (min-width: 768px) {
  .pk__pair { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 1200px) {
  .pk__h1 { font-size: 24px; line-height: 36px; }
  .pk__card { padding: var(--space-4); border-radius: 20px; }
}
</style>
