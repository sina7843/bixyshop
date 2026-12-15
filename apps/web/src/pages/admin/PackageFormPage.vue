<script setup lang="ts">
// F-UI-08 (b): new package of a game, own page (more than 5 fields). Price mode «از دلار» (V-01) or «ثابت».
// Review: /admin/products/pubg/packages/new?fixture=design (&state=sample fills the 325 یوسی sample).
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Breadcrumb, Button, Icon, Notice, SegmentedControl, Select, Switch, TextField, formatToman } from '@/ds'
import PageState from '@/components/PageState.vue'
import { fixturesOn, useScreen } from '@/fixtures'
import { FULFILLMENT_LABELS_FA, FULFILLMENT_TYPES, PLATFORMS, PLATFORM_LABELS_FA, REGIONS, REGION_LABELS_FA, parseDecimal, toLatinDigits, type Platform, type Region } from '@bixyshop/shared'
import { api, errorMessage } from '@/lib/api'
import { tomanToIrr, type AdminGame, type AdminPackage } from '@/lib/admin-catalog'
import { isDesktop } from '@/lib/viewport'
import { notConnected, toast } from '@/lib/toast'

type Fixture = typeof import('@/fixtures/screens/s5-admin-products').default
type Screen = Fixture & { live?: { game: AdminGame; dollars: { id: string; name: string }[] } }
const route = useRoute()
const router = useRouter()
// The game and the named dollars (BIXY-03 GET /api/admin/rates) come from the API.
async function loadForm(): Promise<Screen> {
  const [{ game }, rates] = await Promise.all([
    api<{ game: AdminGame }>(`/api/admin/products/${encodeURIComponent(String(route.params.gameId))}`),
    api<{ series: { id: string; name: string }[] }>('/api/admin/rates'),
  ])
  const dollars = rates.series.map((d) => ({ id: d.id, name: d.name }))
  return { gameOptions: [{ value: game.id, label: game.nameEn }], game: { name: game.nameEn }, dollars, live: { game, dollars } } as unknown as Screen
}
const { data: fx, state: screen, retry } = useScreen<Screen>('s5-admin-products', { load: loadForm })
const live = computed(() => fx.value?.live)
const FULFILLMENT_OPTIONS = FULFILLMENT_TYPES.map((f) => ({ value: f, label: FULFILLMENT_LABELS_FA[f] }))
const platformOptions = computed(() => (live.value?.game.platforms ?? PLATFORMS).map((p: Platform) => ({ value: p, label: PLATFORM_LABELS_FA[p] })))
const regionOptions = computed(() => (live.value?.game.regions ?? REGIONS).map((r: Region) => ({ value: r, label: REGION_LABELS_FA[r] })))

const gameName = computed(() => fx.value?.gameOptions.find((g) => g.value === route.params.gameId)?.label ?? fx.value?.game.name ?? '')
const crumbs = computed(() => [{ label: 'بازی‌ها و بسته‌ها', to: { name: 'admin-products' } }, gameName.value, 'بسته تازه'])

const MODES = ['از دلار', 'ثابت']
const TAGS = ['بدون برچسب', 'پرفروش', 'جدید']
const form = ref({ amount: '', mode: 'از دلار', usd: '', dollar: '', percent: '', fixed: '', price: '', tag: 'بدون برچسب', note: '', on: true, fulfillment: 'player_topup', platform: '', region: '', eta: '30', restrictions: '' })
watch(
  fx,
  (d) => {
    if (!d) return
    form.value.dollar ||= (d.live ? d.dollars[0]?.name : d.dollars[1]?.name) ?? ''
    form.value.platform ||= platformOptions.value[0]?.value ?? ''
    form.value.region ||= regionOptions.value[0]?.value ?? ''
    if (fixturesOn && route.query.state === 'sample') Object.assign(form.value, { amount: '325', usd: '4.99', percent: '10', fixed: '0' })
  },
  { immediate: true },
)

const latin = (s: string) => toLatinDigits(s.trim())
const usdOk = computed(() => /^\d+(\.\d{1,2})?$/.test(latin(form.value.usd)))
const percentOk = computed(() => /^(\d+(\.\d{1,2})?)?$/.test(latin(form.value.percent)))
const fixedOk = computed(() => /^\d*$/.test(latin(form.value.fixed)))
const priceOk = computed(() => /^\d+$/.test(latin(form.value.price)))

// Live: the server preview (POST /api/admin/pricing/simulate, the same engine that stores the price, rounded to a
// whole toman). Design fixture only: a display-only exact-integer sketch of the V-01 formula, never rounded.
const serverToday = ref<bigint | 'fraction' | null>(null)
let simTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => [form.value.usd, form.value.dollar, form.value.percent, form.value.fixed, form.value.mode, live.value],
  () => {
    clearTimeout(simTimer)
    serverToday.value = null
    const d = live.value?.dollars.find((x) => x.name === form.value.dollar)
    if (!d || form.value.mode !== 'از دلار' || !usdOk.value || !percentOk.value || !fixedOk.value) return
    simTimer = setTimeout(async () => {
      try {
        const r = await api<{ evaluation: { priceIrr: string | null } }>('/api/admin/pricing/simulate', {
          method: 'POST',
          body: { usdCents: parseDecimal(form.value.usd, 2)!.toString(), mode: 'FX_BASED', fxSeriesId: d.id, params: { markupBp: Number(parseDecimal(form.value.percent || '0', 2)), fixedFeeIrr: tomanToIrr(form.value.fixed || '0') } },
        })
        serverToday.value = r.evaluation.priceIrr ? BigInt(r.evaluation.priceIrr) / 10n : null
      } catch {
        serverToday.value = null
      }
    }, 350)
  },
)
const today = computed<bigint | 'fraction' | null>(() => {
  if (live.value) return serverToday.value
  const rate = (fx.value?.dollars.find((d) => d.name === form.value.dollar) as { rate?: number } | undefined)?.rate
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
async function save() {
  const f = form.value
  const fromDollar = f.mode === 'از دلار'
  errors.value = {
    amount: f.amount.trim() ? undefined : 'مقدار بسته را بنویسید.',
    usd: !fromDollar || usdOk.value ? undefined : 'قیمت دلاری را با حداکثر دو رقم اعشار بنویسید.',
    percent: !fromDollar || percentOk.value ? undefined : 'درصد را با عدد بنویسید.',
    fixed: !fromDollar || fixedOk.value ? undefined : 'سود ثابت را به تومان و بدون اعشار بنویسید.',
    price: fromDollar || priceOk.value ? undefined : 'قیمت را به تومان و بدون اعشار بنویسید.',
    eta: /^\d{1,5}$/.test(latin(f.eta)) ? undefined : 'زمان تحویل را به دقیقه و با عدد بنویسید.',
  }
  if (Object.values(errors.value).some(Boolean)) return
  if (!live.value) return notConnected('PackageFormPage:ذخیره بسته')
  // POST /api/admin/products/:gameId/packages; prices travel as IRR (toman × 10). The «از دلار» price is BIXY-03's.
  const body = {
    label: latin(f.amount),
    platform: f.platform,
    region: f.region,
    fulfillmentType: f.fulfillment,
    etaMinutes: Number(latin(f.eta)),
    restrictions: f.restrictions,
    priceMode: fromDollar ? 'usd' : 'fixed',
    ...(fromDollar
      ? { usdCents: parseDecimal(f.usd, 2)!.toString(), dollarName: f.dollar, profitPercentBp: Number(parseDecimal(f.percent || '0', 2)), profitFixedIrr: tomanToIrr(f.fixed || '0') }
      : { priceIrr: tomanToIrr(f.price) }),
    tag: ({ 'پرفروش': 'bestseller', 'جدید': 'new' } as Record<string, string>)[f.tag] ?? 'none',
    note: f.note,
    available: f.on,
  }
  saving.value = true
  try {
    const r = await api<{ package: AdminPackage }>(`/api/admin/products/${live.value.game.id}/packages`, { method: 'POST', body })
    toast('بسته ذخیره شد. برای فروش، بررسی انطباق و خرید از تأمین‌کننده را ثبت کنید.')
    void router.push({ name: 'admin-package', params: { packageId: r.package.id } })
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    saving.value = false
  }
}
const saving = ref(false)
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
      <!-- DESIGN REVIEW NEEDED: BIXY-02 delivery, platform, region and ETA fields -->
      <div class="pk__pair">
        <Select v-model:value="form.fulfillment" label="روش تحویل" :options="FULFILLMENT_OPTIONS" />
        <TextField v-model:value="form.eta" label="زمان تقریبی تحویل (دقیقه)" dir="ltr" required :error="errors.eta" :input-props="{ inputmode: 'numeric', autocomplete: 'off' }" />
      </div>
      <div class="pk__pair">
        <Select v-model:value="form.platform" label="پلتفرم" :options="platformOptions" />
        <Select v-model:value="form.region" label="منطقه" :options="regionOptions" />
      </div>
      <TextField v-model:value="form.restrictions" label="محدودیت‌ها و شرایط بازگشت" placeholder="مثلاً: بعد از استفاده‌ی کد برگشت ندارد." help="به مشتری نشان داده می‌شود." />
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
        <Notice v-if="live && !fx.dollars.length" tone="info">هنوز دلاری ساخته نشده است؛ اول در «نرخ و سود» یک دلار بسازید. تا آن موقع این بسته قیمت فروش ندارد و فروخته نمی‌شود.</Notice>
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
      <Button variant="primary" :block="!isDesktop" icon="check" :loading="saving" @click="save">ذخیره بسته</Button>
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
