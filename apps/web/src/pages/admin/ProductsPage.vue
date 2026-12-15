<script setup lang="ts">
import BxPicture from '@/ds/_Picture.vue'
// s5-admin-products (A03, A04): games/services, their packages, order-form fields and game images.
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Button, Checkbox, ConfirmDialog, FilterBar, Icon, IconButton, Notice, RadioGroup, Select, StatusChip, Switch, TextField } from '@/ds'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import { fixturesOn, useScreen } from '@/fixtures'
import { PLATFORMS, PLATFORM_LABELS_FA, REGIONS, REGION_LABELS_FA, type FieldType } from '@bixyshop/shared'
import { api, errorMessage } from '@/lib/api'
import { FIELD_TYPE_FA, STATUS_FA, fieldTypeOf, irrToTomanString, type AdminField, type AdminGame, type AdminPackage } from '@/lib/admin-catalog'
import { asset } from '@/lib/assets'
import { loadCategories } from '@/lib/catalog'
import { formatToman } from '@/lib/format'
import { isDesktop } from '@/lib/viewport'
import { notConnected, toast } from '@/lib/toast'

type Fixture = typeof import('@/fixtures/screens/s5-admin-products').default
/** BIXY-02: API data mapped onto the board's shape; `live` keeps the ids and raw rows the board has no slot for. */
type Live = { game: AdminGame | null; packs: AdminPackage[]; fields: AdminField[]; categories: { slug: string; title: string }[] }
type Screen = Fixture & { live?: Live }

const route = useRoute()
const router = useRouter()
const liveGame = ref(typeof route.query.game === 'string' ? route.query.game : '')
const TAG_FA = { none: '', bestseller: 'پرفروش', new: 'جدید' } as const
const fieldMeta = (f: AdminField) =>
  [FIELD_TYPE_FA[f.type], f.required ? 'اجباری' : 'اختیاری', f.minLength && f.maxLength ? `${f.minLength.toLocaleString('fa-IR')} تا ${f.maxLength.toLocaleString('fa-IR')} نویسه` : '', f.packageIds ? 'فقط بسته‌های انتخابی' : '']
    .filter(Boolean)
    .join('، ')

async function loadProducts(): Promise<Screen> {
  const [{ games }, cats] = await Promise.all([api<{ games: AdminGame[] }>('/api/admin/products'), loadCategories()])
  const id = games.find((g) => g.id === liveGame.value)?.id ?? games[0]?.id ?? ''
  const d = id ? await api<{ game: AdminGame; packages: AdminPackage[]; fields: AdminField[] }>(`/api/admin/products/${id}`) : null
  const g = d?.game
  const meta = g ? `${g.unitName}، ${(d!.packages.length).toLocaleString('fa-IR')} بسته${g.isDemo ? '، نمونه‌ی نمایشی' : ''}` : ''
  return {
    selected: id,
    game: { name: g?.nameEn ?? '', metaMobile: meta, metaDesktop: meta, visible: g?.status === 'published' },
    gameOptions: games.map((x) => ({ value: x.id, label: x.nameEn })),
    games: games.map((x) => ({
      id: x.id,
      icon: x.platforms.includes('mobile') ? 'mobile' : 'computer',
      name: x.nameEn,
      meta: `${x.unitName}، ${(x.packageCount ?? 0).toLocaleString('fa-IR')} بسته`,
      state: STATUS_FA[x.status],
      tone: x.status === 'published' ? ('ok' as const) : ('neutral' as const),
    })),
    packs: (d?.packages ?? []).map((p) => ({
      name: `${p.label} ${p.unitName}`,
      mode: p.priceMode === 'fixed' ? 'ثابت' : 'از دلار',
      usd: p.usdCents ? `$${(Number(p.usdCents) / 100).toFixed(2)}` : '',
      dollar: p.dollarName ?? '',
      profit: [p.profitPercentBp ? `${(p.profitPercentBp / 100).toLocaleString('fa-IR')}٪` : '', p.profitFixedIrr && p.profitFixedIrr !== '0' ? `${formatToman(irrToTomanString(p.profitFixedIrr))} تومان` : ''].filter(Boolean).join(' + '),
      price: irrToTomanString(p.priceIrr),
      tag: TAG_FA[p.tag],
      on: p.available,
      image: '',
    })),
    categories: cats.map((c) => c.titleFa),
    dollars: [],
    fields: (d?.fields ?? []).map((f) => ({ label: f.label, meta: fieldMeta(f) })),
    live: { game: g ?? null, packs: d?.packages ?? [], fields: d?.fields ?? [], categories: cats.map((c) => ({ slug: c.slug, title: c.titleFa })) },
  } as unknown as Screen
}

const { data: fx, state: screen, retry } = useScreen<Screen>('s5-admin-products', { load: loadProducts, isEmpty: (d) => !d.live?.game })
const live = computed(() => fx.value?.live)

const selected = ref('')
const query = ref('')
const visible = ref(false)
const packOn = ref<boolean[]>([])
const saving = ref(false)
const fields = ref<{ label: string; meta: string }[]>([])
const fieldIds = ref<string[]>([])

watch(
  fx,
  (d) => {
    if (!d) return
    selected.value = d.selected
    visible.value = d.game.visible
    packOn.value = d.packs.map((p) => p.on)
    fields.value = d.fields.map((f) => ({ ...f }))
    fieldIds.value = d.live?.fields.map((f) => f.id) ?? []
  },
  { immediate: true },
)

const games = computed(() => (fx.value?.games ?? []).filter((g) => g.name.toLowerCase().includes(query.value.trim().toLowerCase())))

function pickGame(id: string) {
  selected.value = id
  if (!live.value) return
  liveGame.value = id
  void router.replace({ query: { ...route.query, game: id } })
  void retry()
}
async function run(task: () => Promise<unknown>, done?: string) {
  saving.value = true
  try {
    await task()
    if (done) toast(done)
    await retry()
    return true
  } catch (e) {
    toast(errorMessage(e), 'err')
    return false
  } finally {
    saving.value = false
  }
}
function save() {
  const l = live.value
  if (!l?.game) return notConnected('ProductsPage:save')
  const g = l.game
  void run(async () => {
    const status = visible.value ? 'published' : g.status === 'published' ? 'hidden' : g.status
    if (status !== g.status) await api(`/api/admin/products/${g.id}`, { method: 'PATCH', body: { status } })
    for (const [i, p] of l.packs.entries())
      if (packOn.value[i] !== p.available) await api(`/api/admin/packages/${p.id}`, { method: 'PATCH', body: { available: packOn.value[i] } })
    if (fieldIds.value.join() !== l.fields.map((f) => f.id).join()) await api(`/api/admin/products/${g.id}/field-order`, { method: 'PUT', body: { fieldIds: fieldIds.value } })
  }, 'تغییرات ذخیره شد.')
}
// F-UI-08 forms. Review: ?fixture=design&open=game | field
const q = fixturesOn ? route.query.open : undefined
const open = ref<'game' | 'field' | null>(null)
const game = ref({ fa: '', en: '', category: '', active: true, unit: '', platform: 'mobile', region: 'global' })
const FIELD_TYPES = Object.values(FIELD_TYPE_FA)
const PLATFORM_OPTIONS = PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS_FA[p] }))
const REGION_OPTIONS = REGIONS.map((r) => ({ value: r, label: REGION_LABELS_FA[r] }))
const field = ref({ index: -1, label: '', type: 'متن', required: true, help: '', scope: 'all', packs: [] as boolean[], options: [''] })
const removing = ref<number | null>(null)

function addGame() {
  game.value = { fa: '', en: '', category: '', active: true, unit: '', platform: 'mobile', region: 'global' }
  open.value = 'game'
}
function addPack() {
  router.push({ name: 'admin-package-new', params: { gameId: selected.value }, query: fixturesOn ? { fixture: route.query.fixture } : {} })
}
function fieldForm(index: number) {
  const f = fields.value[index]
  const raw = live.value?.fields.find((x) => x.id === fieldIds.value[index])
  const packs = live.value?.packs
  field.value = raw
    ? { index, label: raw.label, type: FIELD_TYPE_FA[raw.type], required: raw.required, help: raw.help ?? '', scope: raw.packageIds ? 'some' : 'all', packs: (packs ?? []).map((p) => !!raw.packageIds?.includes(p.id)), options: raw.options.length ? [...raw.options] : [''] }
    : { index, label: f?.label ?? '', type: FIELD_TYPES.find((t) => f?.meta.startsWith(t)) ?? 'متن', required: true, help: '', scope: 'all', packs: (fx.value?.packs ?? []).map(() => false), options: [''] }
  open.value = 'field'
}
function addField() {
  fieldForm(-1)
}
function editField(index: number) {
  fieldForm(index)
}
function moveField(i: number, by: -1 | 1) {
  // Order is saved with «ذخیره تغییرات» (PUT /api/admin/products/:gameId/field-order).
  const j = i + by
  if (j < 0 || j >= fields.value.length) return
  for (const list of [fields.value, fieldIds.value] as unknown[][]) if (list.length > j) [list[i], list[j]] = [list[j], list[i]]
}
function removeField() {
  const id = removing.value === null ? undefined : fieldIds.value[removing.value]
  removing.value = null
  if (!live.value || !id) return notConnected('ProductsPage:حذف فیلد')
  void run(() => api(`/api/admin/fields/${id}`, { method: 'DELETE' }), 'فیلد حذف شد.')
}
async function submitForm(id: string) {
  const l = live.value
  if (!l) {
    open.value = null
    return notConnected(id)
  }
  if (open.value === 'game') {
    const g = game.value
    const category = l.categories.find((c) => c.title === g.category)?.slug
    const ok = await run(async () => {
      const r = await api<{ game: AdminGame }>('/api/admin/products', {
        method: 'POST',
        body: { nameFa: g.fa, nameEn: g.en, unitName: g.unit, categories: category ? [category] : [], platforms: [g.platform], regions: [g.region], status: g.active ? 'published' : 'draft' },
      })
      liveGame.value = r.game.id
    }, 'بازی ساخته شد.')
    if (ok) open.value = null
    return
  }
  const f = field.value
  const type = fieldTypeOf(f.type) as FieldType
  const body = {
    label: f.label,
    type,
    required: f.required,
    help: f.help,
    options: type === 'choice' ? f.options.map((o) => o.trim()).filter(Boolean) : [],
    packageIds: f.scope === 'some' ? (l.packs.filter((_, i) => f.packs[i]).map((p) => p.id)) : null,
  }
  const fid = fieldIds.value[f.index]
  const ok = await run(
    () => (f.index < 0 || !fid ? api(`/api/admin/products/${l.game!.id}/fields`, { method: 'POST', body }) : api(`/api/admin/fields/${fid}`, { method: 'PATCH', body })),
    'فیلد ذخیره شد.',
  )
  if (ok) open.value = null
}
watch(
  fx,
  (d) => {
    if (!d || !q) return
    if (q === 'game') addGame()
    else if (q === 'field') fieldForm(-1)
    else if (q === 'field-choice') {
      fieldForm(-1)
      field.value.type = 'انتخابی'
      field.value.scope = 'some'
    }
  },
  { immediate: true },
)
function upload(_kind: 'pack' | 'cover' | 'icon', _index?: number) {
  // API: POST /admin/products/:gameId/images — image upload and its AVIF/WebP pipeline are not built yet (BIXY-02 note).
  notConnected('ProductsPage:upload')
}
/** Live rows link to the package's compliance and stock page. */
const packLink = (i: number) => {
  const id = live.value?.packs[i]?.id
  return id ? { name: 'admin-package', params: { packageId: id } } : undefined
}
</script>

<template>
  <main v-if="fx && screen !== 'empty'" class="adm-page prd">
    <div class="prd__head">
      <div class="prd__titles">
        <h1 class="prd__h1">بازی‌ها و بسته‌ها</h1>
        <p v-if="isDesktop" class="prd__lead">قیمت‌ها، فیلدهای فرم سفارش و تصویر هر بازی. ارقام نمونه‌اند.</p>
      </div>
      <Button v-if="isDesktop" variant="secondary" size="sm" icon="plus" @click="addGame">بازی یا خدمت جدید</Button>
      <IconButton v-else icon="plus" label="بازی یا خدمت جدید" @click="addGame" />
    </div>

    <Select v-if="!isDesktop" label="بازی" :options="fx.gameOptions" :value="selected" @update:value="pickGame" />

    <div class="prd__grid">
      <section v-if="isDesktop" class="prd__games" aria-label="بازی‌ها">
        <FilterBar v-model:query="query" search="جست‌وجوی بازی" />
        <button
          v-for="g in games"
          :key="g.id"
          type="button"
          :class="['prd__game', g.id === selected && 'is-on']"
          :aria-current="g.id === selected ? 'true' : undefined"
          @click="pickGame(g.id)"
        >
          <span class="prd__gicon"><Icon :name="g.icon" :size="18" /></span>
          <span class="prd__gtext"><b><span dir="auto">{{ g.name }}</span></b><small>{{ g.meta }}</small></span>
          <StatusChip :tone="g.tone" size="sm">{{ g.state }}</StatusChip>
        </button>
        <NoResults v-if="!games.length" @clear="query = ''" />
      </section>

      <div class="prd__col">
        <section class="prd__card prd__game-head">
          <div class="prd__gh-text">
            <b class="prd__gh-name"><span dir="auto">{{ fx.game.name }}</span></b>
            <span class="prd__gh-meta">{{ isDesktop ? fx.game.metaDesktop : fx.game.metaMobile }}</span>
          </div>
          <Switch v-model:checked="visible" label="نمایش در فروشگاه" />
          <template v-if="isDesktop">
            <Button v-if="live?.game" :to="{ name: 'game', params: { gameSlug: live.game.slug } }" variant="ghost" size="sm" icon="eye">پیش‌نمایش</Button>
            <Button v-else @click="notConnected('ProductsPage:پیش‌نمایش')" variant="ghost" size="sm" icon="eye">پیش‌نمایش</Button>
            <Button variant="primary" size="sm" icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
          </template>
        </section>

        <section v-if="isDesktop" class="prd__card prd__packs-d">
          <div class="prd__sec-head prd__sec-head--wrap">
            <h2 class="prd__h2">بسته‌ها</h2>
            <div class="prd__sec-actions">
              <Button variant="ghost" size="sm" icon="plus" @click="addPack">افزودن بسته</Button>
            </div>
          </div>
          <div class="prd__scroll" tabindex="0" role="region" aria-label="جدول بسته‌ها، با اسکرول افقی">
            <table class="prd__table">
              <thead>
                <tr>
                  <th class="prd__th-img">تصویر</th>
                  <th>بسته</th>
                  <th>قیمت‌گذاری</th>
                  <th>قیمت دلاری</th>
                  <th>دلار</th>
                  <th>سود</th>
                  <th>قیمت فروش (تومان)</th>
                  <th>برچسب</th>
                  <th>فروش</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(p, i) in fx.packs" :key="p.name">
                  <td>
                    <button type="button" class="prd__img" :aria-label="asset(p.image) ? `تغییر تصویر بسته ${p.name}` : `بارگذاری تصویر بسته ${p.name}`" @click="upload('pack', i)">
                      <BxPicture v-if="asset(p.image)" :src="asset(p.image)" alt="" class="prd__img-pic" />
                      <Icon v-else name="image" :size="18" />
                    </button>
                  </td>
                  <td class="prd__strong"><RouterLink v-if="packLink(i)" :to="packLink(i)!" class="prd__link">{{ p.name }}</RouterLink><template v-else>{{ p.name }}</template></td>
                  <td class="prd__soft">{{ p.mode }}</td>
                  <td class="prd__soft"><bdi v-if="p.usd" dir="ltr">{{ p.usd }}</bdi><template v-else>—</template></td>
                  <td class="prd__soft">{{ p.dollar || '—' }}</td>
                  <td class="prd__soft">{{ p.profit || '—' }}</td>
                  <td class="prd__strong">{{ p.price ? formatToman(p.price) : '—' }}</td>
                  <td><StatusChip v-if="p.tag" tone="brand" size="sm">{{ p.tag }}</StatusChip></td>
                  <td><Switch v-model:checked="packOn[i]" :label="packOn[i] ? 'فعال' : 'ناموجود'" /></td>
                </tr>
              </tbody>
            </table>
          </div>
          <span v-if="live" class="prd__hint">برای بررسی انطباق، خرید از تأمین‌کننده و موجودی، روی نام بسته بزنید.</span>
          <span class="prd__hint">تصویر بسته اختیاری است. بدون تصویر، کاشی بسته فقط عدد و واحد را نشان می‌دهد؛ مدیریت هر وقت بخواهد تصویر را بارگذاری یا عوض می‌کند.</span>
        </section>

        <section v-else class="prd__packs-m">
          <div class="prd__sec-head">
            <h2 class="prd__h2">بسته‌ها</h2>
            <Button variant="ghost" size="md" icon="plus" @click="addPack">افزودن</Button>
          </div>
          <span class="prd__hint">تصویر هر بسته اختیاری است و مدیریت هر وقت بخواهد بارگذاری می‌کند.</span>
          <span v-if="live" class="prd__hint">برای بررسی انطباق، خرید از تأمین‌کننده و موجودی، روی نام بسته بزنید.</span>
          <div class="prd__list">
            <div v-for="(p, i) in fx.packs" :key="p.name" class="prd__row">
              <button type="button" class="prd__img" :aria-label="asset(p.image) ? `تغییر تصویر بسته ${p.name}` : `بارگذاری تصویر بسته ${p.name}`" @click="upload('pack', i)">
                <BxPicture v-if="asset(p.image)" :src="asset(p.image)" alt="" class="prd__img-pic" />
                <Icon v-else name="image" :size="18" />
              </button>
              <span class="prd__row-text">
                <b><RouterLink v-if="packLink(i)" :to="packLink(i)!" class="prd__link">{{ p.name }}</RouterLink><template v-else>{{ p.name }}</template></b>
                <small v-if="p.usd">{{ p.mode }}، <bdi dir="ltr">{{ p.usd }}</bdi> × {{ p.dollar }}</small>
                <small v-else>{{ p.mode }}</small>
                <small v-if="p.profit">سود {{ p.profit }}</small>
              </span>
              <b class="prd__row-price">{{ p.price ? formatToman(p.price) : '—' }}</b>
              <Switch v-model:checked="packOn[i]" :aria-label="`فروش بسته ${p.name}`" />
            </div>
          </div>
        </section>

        <div class="prd__pair">
          <section class="prd__card prd__fields">
            <div class="prd__sec-head">
              <h2 class="prd__h2">فیلدهای فرم سفارش</h2>
              <Button v-if="isDesktop" variant="ghost" size="sm" icon="plus" @click="addField">افزودن فیلد</Button>
              <Button v-else variant="ghost" size="md" icon="plus" @click="addField">افزودن</Button>
            </div>
            <div v-for="(f, i) in fields" :key="f.label" class="prd__field">
              <span class="prd__field-text"><b>{{ f.label }}</b><small>{{ f.meta }}</small></span>
              <span class="prd__field-acts">
                <IconButton class="prd__up" icon="chevron-down" :label="`بالا بردن فیلد ${f.label}`" variant="ghost" size="sm" :disabled="i === 0" @click="moveField(i, -1)" />
                <IconButton icon="chevron-down" :label="`پایین بردن فیلد ${f.label}`" variant="ghost" size="sm" :disabled="i === fields.length - 1" @click="moveField(i, 1)" />
                <IconButton icon="edit" :label="`ویرایش فیلد ${f.label}`" variant="ghost" size="sm" @click="editField(i)" />
                <IconButton icon="trash" :label="`حذف فیلد ${f.label}`" variant="ghost" size="sm" @click="removing = i" />
              </span>
            </div>
            <span v-if="isDesktop" class="prd__hint">مشتری این فیلدها را برای هر اکانت جدا پر می‌کند.</span>
          </section>

          <section class="prd__card prd__images">
            <h2 class="prd__h2">تصویر بازی</h2>
            <div class="prd__drops">
              <button type="button" class="prd__drop" @click="upload('cover')">
                <Icon name="image" :size="22" />
                <template v-if="isDesktop"><b>کاور</b><span>۲٫۵:۱</span></template>
                <b v-else>کاور ۲٫۵:۱</b>
              </button>
              <button type="button" class="prd__drop" @click="upload('icon')">
                <Icon name="upload" :size="22" />
                <template v-if="isDesktop"><b>آیکون</b><span>۱:۱</span></template>
                <b v-else>آیکون ۱:۱</b>
              </button>
            </div>
            <Notice v-if="isDesktop" tone="info">بدون تصویر، پس‌زمینه جایگزین فروشگاه نمایش داده می‌شود. تصویر یا آیکون رسمی بازی را فقط با مجوز ناشر بارگذاری کنید.</Notice>
            <span v-else class="prd__note">تصویر یا آیکون رسمی فقط با مجوز ناشر. بدون تصویر، پس‌زمینه جایگزین نمایش داده می‌شود.</span>
          </section>
        </div>

        <Button v-if="!isDesktop" variant="primary" size="lg" block icon="check" :loading="saving" @click="save">ذخیره تغییرات</Button>
      </div>
    </div>
  </main>
  <PageState v-else :state="screen" @retry="retry">
    <template #action><Button variant="secondary" icon="plus" @click="addGame">بازی یا خدمت جدید</Button></template>
  </PageState>
  <template v-if="fx">
    <!-- DESIGN REVIEW NEEDED: F-UI-08 (a) game or service -->
    <FormDialog v-if="open === 'game'" title="بازی یا خدمت جدید" submit-label="ساخت" @submit="submitForm('ProductsPage:addGame')" @close="open = null">
      <TextField v-model:value="game.fa" label="نام فارسی" required placeholder="پابجی موبایل" />
      <TextField v-model:value="game.en" label="نام لاتین" dir="ltr" required placeholder="PUBG Mobile" />
      <Select v-model:value="game.category" label="دسته" placeholder="انتخاب کنید" :options="[...fx.categories]" />
      <TextField v-model:value="game.unit" label="واحد ارز بازی" required placeholder="یوسی" />
      <Select v-model:value="game.platform" label="پلتفرم" :options="PLATFORM_OPTIONS" />
      <Select v-model:value="game.region" label="منطقه‌ی فروش" :options="REGION_OPTIONS" />
      <Switch v-model:checked="game.active" label="فعال" description="خاموش: در فروشگاه دیده نمی‌شود." />
      <p class="prd__form-note">فیلدهای فرم سفارش را بعد از ساخت، در «فیلدهای فرم سفارش» اضافه کنید.</p>
    </FormDialog>
    <!-- DESIGN REVIEW NEEDED: F-UI-08 (c) order field -->
    <FormDialog v-else-if="open === 'field'" :title="field.index < 0 ? 'فیلد تازه' : `ویرایش فیلد ${field.label}`" submit-label="ذخیره فیلد" :width="520" @submit="submitForm(field.index < 0 ? 'ProductsPage:addField' : 'ProductsPage:editField')" @close="open = null">
      <TextField v-model:value="field.label" label="عنوان فیلد" required />
      <Select v-model:value="field.type" label="نوع" :options="FIELD_TYPES" />
      <Notice v-if="field.type === 'رمز'" tone="info">رمزها رمزنگاری می‌شوند، فقط مسئول همان ردیف آن‌ها را می‌بیند و بعد از انجام سفارش پاک می‌شوند.</Notice>
      <fieldset v-if="field.type === 'انتخابی'" class="prd__set">
        <legend class="prd__legend">گزینه‌ها</legend>
        <div v-for="(_, oi) in field.options" :key="oi" class="prd__opt">
          <TextField v-model:value="field.options[oi]" :label="`گزینه ${oi + 1}`" />
          <IconButton icon="trash" :label="`حذف گزینه ${oi + 1}`" variant="ghost" :disabled="field.options.length < 2" @click="field.options.splice(oi, 1)" />
        </div>
        <Button variant="ghost" size="sm" icon="plus" @click="field.options.push('')">افزودن گزینه</Button>
      </fieldset>
      <Switch v-model:checked="field.required" label="اجباری" />
      <TextField v-model:value="field.help" label="راهنما" placeholder="مثلاً: عدد زیر نام در پروفایل بازی" />
      <RadioGroup v-model:value="field.scope" label="برای بسته‌های" :options="[{ value: 'all', label: 'همه' }, { value: 'some', label: 'بسته‌های انتخابی' }]" />
      <fieldset v-if="field.scope === 'some'" class="prd__set">
        <legend class="bx-sr">بسته‌ها</legend>
        <Checkbox v-for="(p, pi) in fx.packs" :key="p.name" v-model:checked="field.packs[pi]" :label="p.name" />
      </fieldset>
    </FormDialog>
    <ConfirmDialog v-if="removing !== null && fields[removing]" :title="`حذف فیلد ${fields[removing]!.label}؟`" confirm-label="حذف" danger @confirm="removeField" @cancel="removing = null">
      این فیلد از فرم سفارش برداشته می‌شود. سفارش‌های قبلی مقدارشان را نگه می‌دارند.
    </ConfirmDialog>
  </template>
</template>

<style scoped>
.prd__head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.prd__titles { display: flex; flex-direction: column; gap: 2px; }
.prd__h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.prd__lead { margin: 0; font-size: 13px; line-height: 22px; color: var(--fg-2); }
.prd__grid, .prd__col, .prd__pair { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.prd__card { display: flex; flex-direction: column; gap: var(--space-2); padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.prd__game-head { gap: 10px; }
.prd__gh-text { display: flex; flex-direction: column; flex-grow: 1; }
.prd__gh-name { font-size: 16px; line-height: 26px; font-weight: 900; }
.prd__gh-meta { font-size: 12px; color: var(--fg-3); }
.prd__sec-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
.prd__sec-head--wrap { flex-wrap: wrap; }
.prd__sec-actions { display: flex; align-items: center; gap: var(--space-2); }
.prd__h2 { margin: 0; font-size: 15px; line-height: 24px; font-weight: 800; }
.prd__hint { font-size: 11.5px; line-height: 18px; color: var(--fg-3); }
.prd__note { font-size: 12px; line-height: 20px; color: var(--fg-3); }
.prd__packs-m { display: flex; flex-direction: column; gap: var(--space-2); }
.prd__list { display: flex; flex-direction: column; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; overflow: hidden; }
.prd__row { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-bottom: 1px solid var(--line); }
.prd__row-text { display: flex; flex-direction: column; flex-grow: 1; min-width: 0; }
.prd__row-text b { font-size: 13.5px; line-height: 20px; font-weight: 800; }
.prd__row-text small, .prd__field-text small, .prd__gtext small { font-size: 11.5px; color: var(--fg-3); }
.prd__row-price { font-size: 13px; font-weight: 800; white-space: nowrap; }
.prd__link { color: inherit; text-decoration: underline dotted; text-underline-offset: 4px; }
.prd__img { width: 36px; height: 36px; flex: none; padding: 0; border-radius: 10px; border: 1.5px dashed var(--line-strong); background: var(--surface-2); color: var(--fg-3); display: grid; place-items: center; cursor: pointer; }
.prd__img-pic { width: 100%; height: 100%; object-fit: contain; border-radius: inherit; }
.prd__field { display: flex; align-items: center; gap: 10px; padding: 8px 10px; background: var(--surface-2); border-radius: 12px; }
.prd__field-text { display: flex; flex-direction: column; flex-grow: 1; }
.prd__field-text b { font-size: 13px; line-height: 20px; font-weight: 800; }
.prd__field-acts { display: flex; align-items: center; flex: none; }
.prd__up :deep(svg) { transform: rotate(180deg); }
.prd__form-note { margin: 0; font-size: 12px; line-height: 20px; color: var(--fg-3); }
.prd__set { display: flex; flex-direction: column; gap: var(--space-2); margin: 0; padding: 0; border: 0; }
.prd__legend { margin-block-end: 6px; font-size: 13px; line-height: 20px; font-weight: 700; }
.prd__opt { display: flex; align-items: flex-end; gap: var(--space-1); }
.prd__opt > :first-child { flex-grow: 1; }
.prd__drops { display: grid; grid-template-columns: 2fr 1fr; gap: var(--space-2); }
.prd__drop { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-1); min-height: 88px; border: 1.5px dashed var(--line-strong); border-radius: 14px; background: var(--surface-2); color: var(--fg-2); font: inherit; font-size: 12px; cursor: pointer; }
.prd__drop b { color: var(--brand-fg); }
.prd__drop span { color: var(--fg-3); }

@media (min-width: 1200px) {
  .prd__head { align-items: flex-end; gap: var(--space-4); flex-wrap: wrap; }
  .prd__h1 { font-size: 24px; line-height: 36px; }
  .prd__grid { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: var(--space-4); align-items: start; }
  .prd__games { display: flex; flex-direction: column; gap: 6px; padding: var(--space-3); background: var(--surface); border: 1px solid var(--line); border-radius: 20px; }
  .prd__game { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 6px 10px; border-radius: 12px; text-decoration: none; color: var(--fg); width: 100%; box-sizing: border-box; border: 0; background: none; font: inherit; text-align: start; cursor: pointer; }
  .prd__game.is-on { background: var(--brand-soft); }
  .prd__gicon { width: 34px; height: 34px; border-radius: 10px; background: var(--surface-2); color: var(--fg-2); display: grid; place-items: center; flex: none; }
  .prd__gtext { display: flex; flex-direction: column; flex-grow: 1; min-width: 0; }
  .prd__gtext b { font-size: 13.5px; line-height: 20px; font-weight: 800; }
  .prd__card { gap: 10px; padding: var(--space-4); border-radius: 20px; }
  .prd__game-head { flex-direction: row; align-items: center; gap: var(--space-3); flex-wrap: wrap; padding: 14px var(--space-4); }
  .prd__gh-name { font-size: 18px; line-height: 28px; }
  .prd__h2 { font-size: 16px; line-height: 26px; }
  .prd__scroll { overflow-x: auto; }
  .prd__table { width: 100%; min-width: 880px; border-collapse: separate; border-spacing: 0; font-size: 13px; line-height: 20px; }
  .prd__table th { text-align: start; padding: 8px 12px; background: var(--surface-2); color: var(--fg-2); font-size: 12px; font-weight: 800; }
  .prd__table th:first-child { border-radius: 0 10px 10px 0; }
  .prd__table th:last-child { border-radius: 10px 0 0 10px; }
  .prd__th-img { width: 52px; }
  .prd__table td { padding: 8px 12px; border-bottom: 1px solid var(--line); }
  .prd__strong { font-weight: 800; }
  .prd__soft { color: var(--fg-2); }
  .prd__pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .prd__field { padding: 10px 12px; }
  .prd__field-text b { font-size: 13.5px; }
  .prd__drops { gap: 10px; }
  .prd__drop { min-height: 104px; padding: var(--space-3); }
}
</style>
