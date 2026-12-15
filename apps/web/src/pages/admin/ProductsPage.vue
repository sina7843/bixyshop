<script setup lang="ts">
// s5-admin-products (A03, A04): games/services, their packages, order-form fields and game images.
import { computed, ref, watch } from 'vue'
import { Button, FilterBar, Icon, IconButton, Notice, Select, StatusChip, Switch } from '@/ds'
import PageState from '@/components/PageState.vue'
import NoResults from '@/components/NoResults.vue'
import { useScreen } from '@/fixtures'
import { formatToman } from '@/lib/format'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-products').default>('s5-admin-products')

const selected = ref('')
const query = ref('')
const visible = ref(false)
const packOn = ref<boolean[]>([])
const saving = ref(false)

watch(
  fx,
  (d) => {
    if (!d) return
    selected.value = d.selected
    visible.value = d.game.visible
    packOn.value = d.packs.map((p) => p.on)
  },
  { immediate: true },
)

const games = computed(() => (fx.value?.games ?? []).filter((g) => g.name.toLowerCase().includes(query.value.trim().toLowerCase())))

function pickGame(id: string) {
  // API: GET /admin/products/:gameId — loads the game's packages, form fields and images.
  selected.value = id
}
function save() {
  // API: PUT /admin/products/:gameId { visible, packages[].on, fields, images }
  notConnected('ProductsPage:save')
}
function addGame() {
  // API: POST /admin/products — new game or service (form not drawn on this board).
  notConnected('ProductsPage:addGame')
}
function addPack() {
  // F-UI-08 (b) package form (price mode «از دلار» / «ثابت»); API: POST /admin/products/:gameId/packages.
  notConnected('ProductsPage:addPack')
}
function addField() {
  // API: POST /admin/products/:gameId/fields (form not drawn; field types are an open item).
  notConnected('ProductsPage:addField')
}
function editField(_index: number) {
  // API: PUT /admin/products/:gameId/fields/:fieldId (form not drawn on this board).
  notConnected('ProductsPage:editField')
}
function upload(_kind: 'pack' | 'cover' | 'icon', _index?: number) {
  // API: POST /admin/products/:gameId/images — opens the file picker, uploads on the server.
  notConnected('ProductsPage:upload')
}
</script>

<template>
  <main v-if="fx" class="adm-page prd">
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
            <Button @click="notConnected('ProductsPage:پیش‌نمایش')" variant="ghost" size="sm" icon="eye">پیش‌نمایش</Button>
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
                    <button type="button" class="prd__img" :aria-label="`بارگذاری تصویر بسته ${p.name}`" @click="upload('pack', i)">
                      <Icon name="image" :size="18" />
                    </button>
                  </td>
                  <td class="prd__strong">{{ p.name }}</td>
                  <td class="prd__soft">{{ p.mode }}</td>
                  <td class="prd__soft"><bdi v-if="p.usd" dir="ltr">{{ p.usd }}</bdi><template v-else>—</template></td>
                  <td class="prd__soft">{{ p.dollar || '—' }}</td>
                  <td class="prd__soft">{{ p.profit || '—' }}</td>
                  <td class="prd__strong">{{ formatToman(p.price) }}</td>
                  <td><StatusChip v-if="p.tag" tone="brand" size="sm">{{ p.tag }}</StatusChip></td>
                  <td><Switch v-model:checked="packOn[i]" :label="packOn[i] ? 'فعال' : 'ناموجود'" /></td>
                </tr>
              </tbody>
            </table>
          </div>
          <span class="prd__hint">تصویر بسته اختیاری است. بدون تصویر، کاشی بسته فقط عدد و واحد را نشان می‌دهد؛ مدیریت هر وقت بخواهد تصویر را بارگذاری یا عوض می‌کند.</span>
        </section>

        <section v-else class="prd__packs-m">
          <div class="prd__sec-head">
            <h2 class="prd__h2">بسته‌ها</h2>
            <Button variant="ghost" size="md" icon="plus" @click="addPack">افزودن</Button>
          </div>
          <span class="prd__hint">تصویر هر بسته اختیاری است و مدیریت هر وقت بخواهد بارگذاری می‌کند.</span>
          <div class="prd__list">
            <div v-for="(p, i) in fx.packs" :key="p.name" class="prd__row">
              <button type="button" class="prd__img" :aria-label="`بارگذاری تصویر بسته ${p.name}`" @click="upload('pack', i)">
                <Icon name="image" :size="18" />
              </button>
              <span class="prd__row-text">
                <b>{{ p.name }}</b>
                <small v-if="p.usd">{{ p.mode }}، <bdi dir="ltr">{{ p.usd }}</bdi> × {{ p.dollar }}</small>
                <small v-else>{{ p.mode }}</small>
                <small v-if="p.profit">سود {{ p.profit }}</small>
              </span>
              <b class="prd__row-price">{{ formatToman(p.price) }}</b>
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
            <div v-for="(f, i) in fx.fields" :key="f.label" class="prd__field">
              <Icon v-if="isDesktop" name="dots" :size="18" />
              <span class="prd__field-text"><b>{{ f.label }}</b><small>{{ f.meta }}</small></span>
              <IconButton icon="edit" :label="`ویرایش فیلد ${f.label}`" variant="ghost" :size="isDesktop ? 'sm' : 'md'" @click="editField(i)" />
            </div>
            <span v-if="isDesktop" class="prd__hint">نوع فیلدها: منتظر تأیید فنی. مشتری این فیلدها را برای هر اکانت جدا پر می‌کند.</span>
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
.prd__img { width: 36px; height: 36px; flex: none; padding: 0; border-radius: 10px; border: 1.5px dashed var(--line-strong); background: var(--surface-2); color: var(--fg-3); display: grid; place-items: center; cursor: pointer; }
.prd__field { display: flex; align-items: center; gap: 10px; padding: 8px 10px; background: var(--surface-2); border-radius: 12px; }
.prd__field-text { display: flex; flex-direction: column; flex-grow: 1; }
.prd__field-text b { font-size: 13px; line-height: 20px; font-weight: 800; }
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
