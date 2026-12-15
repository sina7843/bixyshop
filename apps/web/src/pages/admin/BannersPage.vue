<script setup lang="ts">
import BxPicture from '@/ds/_Picture.vue'
// s5-admin-banners (A13): home page banners, list + edit form.
import { computed, reactive, ref, watch } from 'vue'
import { Button, Icon, IconButton, Notice, Select, StatusChip, Switch, TextField } from '@/ds'
import PageState from '@/components/PageState.vue'
import { useScreen } from '@/fixtures'
import { asset } from '@/lib/assets'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-banners').default>('s5-admin-banners')

const form = reactive({ active: false, eyebrow: '', title: '', button: '', target: '', start: '', end: '' })
watch(fx, (d) => d && Object.assign(form, d.form), { immediate: true })

const editing = computed(() => fx.value?.banners.find((b) => b.selected) ?? fx.value?.banners[0])

const saving = ref(false)
function save() {
  // API: PUT /admin/content/banners/:id (form fields, schedule, active flag)
  notConnected('BannersPage:save')
}
</script>

<template>
  <main v-if="fx" class="adm-page">
    <div class="bn-head">
      <div class="bn-head__text">
        <h1 class="bn-h1">بنرهای صفحه اصلی</h1>
        <p v-if="isDesktop" class="bn-lead">ترتیب نمایش با کشیدن عوض می‌شود. متن و دکمه را سایت روی تصویر می‌گذارد.</p>
      </div>
      <!-- API: POST /admin/content/banners (new draft banner) -->
      <Button @click="notConnected('BannersPage:بنر جدید')" v-if="isDesktop" variant="secondary" size="sm" icon="plus">بنر جدید</Button>
      <IconButton @click="notConnected('BannersPage:بنر جدید')" v-else icon="plus" label="بنر جدید" />
    </div>

    <div class="bn-grid">
      <section class="bn-list" aria-label="فهرست بنرها">
        <div v-for="b in fx.banners" :key="b.title" :class="['bn-card', b.selected && 'is-on']">
          <div class="bn-card__top">
            <Icon v-if="isDesktop" name="dots" :size="18" />
            <b class="bn-card__title">{{ b.title }}</b>
            <StatusChip :tone="b.tone" size="sm">{{ b.state }}</StatusChip>
          </div>
          <div v-if="isDesktop" class="bn-card__imgs">
            <BxPicture class="bn-img" :src="asset(b.light)" alt="نسخه روشن" />
            <BxPicture class="bn-img" :src="asset(b.dark)" alt="نسخه تیره" />
          </div>
          <BxPicture v-else class="bn-img" :src="asset(b.light)" alt="نسخه روشن بنر" />
          <span class="bn-card__meta">{{ b.meta }}</span>
        </div>
      </section>

      <section v-if="editing" class="bn-edit">
        <div class="bn-edit__head">
          <h2 class="bn-h2">ویرایش: {{ editing.title }}</h2>
          <Switch v-model:checked="form.active" label="فعال" />
        </div>
        <div v-if="isDesktop" class="bn-two bn-two--10">
          <TextField v-model:value="form.eyebrow" label="برچسب بالای عنوان" />
          <TextField v-model:value="form.button" label="متن دکمه" />
        </div>
        <TextField v-model:value="form.title" label="عنوان" />
        <TextField v-if="!isDesktop" v-model:value="form.button" label="متن دکمه" />
        <Select v-model:value="form.target" label="مقصد دکمه" :options="[...fx.targets]" />
        <b v-if="isDesktop" class="bn-sub">تصویرها</b>
        <div class="bn-slots">
          <div v-for="s in fx.slots" :key="s.name" class="bn-slot">
            <Icon name="image" :size="18" />
            <span class="bn-slot__text"><b>{{ s.name }}</b><small>{{ s.size }}</small></span>
            <StatusChip :tone="s.tone" size="sm">{{ s.check }}</StatusChip>
          </div>
        </div>
        <Notice v-if="isDesktop" tone="info" title="بررسی رنگ پس‌زمینه">رنگ لبه‌های هر تصویر با رنگ صفحه مقایسه می‌شود. اگر تقریباً هم‌رنگ باشد، هشدار «کم‌کنتراست» می‌آید چون لبه بنر دیده نمی‌شود. بررسی خودکار: منتظر تأیید فنی.</Notice>
        <Notice v-else tone="info" title="بررسی رنگ پس‌زمینه">اگر لبه تصویر هم‌رنگ صفحه باشد، هشدار «کم‌کنتراست» می‌آید.</Notice>
        <template v-if="isDesktop">
          <div class="bn-two bn-two--10">
            <TextField v-model:value="form.start" label="شروع نمایش" />
            <TextField v-model:value="form.end" label="پایان نمایش (اختیاری)" placeholder="بدون پایان" />
          </div>
          <div class="bn-actions">
            <!-- API: GET /admin/content/banners/:id/preview -->
            <Button @click="notConnected('BannersPage:پیش‌نمایش')" variant="ghost" size="sm" icon="eye">پیش‌نمایش</Button>
            <Button variant="primary" size="sm" icon="check" :loading="saving" @click="save">ذخیره بنر</Button>
          </div>
        </template>
        <Button v-else variant="primary" size="lg" block icon="check" :loading="saving" @click="save">ذخیره بنر</Button>
      </section>
    </div>
  </main>
  <PageState v-else :state="screen" @retry="retry">
    <template #action><Button variant="secondary" icon="plus" @click="notConnected('BannersPage:بنر جدید')">بنر جدید</Button></template>
  </PageState>
</template>

<style scoped>
.bn-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.bn-head__text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.bn-h1 { margin: 0; font-size: 20px; line-height: 32px; font-weight: 900; }
.bn-lead { margin: 0; font-size: 13px; line-height: 22px; color: var(--fg-2); }
.bn-grid { display: flex; flex-direction: column; gap: 14px; }
.bn-list { display: flex; flex-direction: column; gap: 14px; }
.bn-card { display: flex; flex-direction: column; gap: 8px; padding: 12px; background: var(--surface); border: 1.5px solid var(--line); border-radius: 16px; }
.bn-card.is-on { border-color: var(--brand); }
.bn-card__top { display: flex; align-items: center; gap: 8px; }
.bn-card__title { flex-grow: 1; font-size: 14px; line-height: 22px; font-weight: 800; }
.bn-card__imgs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.bn-img { width: 100%; aspect-ratio: 3 / 1; object-fit: cover; border-radius: 10px; border: 1px solid var(--line); }
.bn-card__meta { font-size: 12px; color: var(--fg-3); }
.bn-edit { display: flex; flex-direction: column; gap: 10px; padding: 14px; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
.bn-edit__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.bn-h2 { margin: 0; font-size: 15px; line-height: 24px; font-weight: 800; }
.bn-sub { font-size: 13px; font-weight: 800; }
.bn-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.bn-slots { display: flex; flex-direction: column; gap: 10px; }
.bn-slot { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 12px; background: var(--surface-2); }
.bn-slot__text { display: flex; flex-direction: column; flex-grow: 1; min-width: 0; }
.bn-slot__text b { font-size: 12.5px; font-weight: 800; }
.bn-slot__text small { font-size: 11px; color: var(--fg-3); }
.bn-actions { display: flex; gap: 8px; justify-content: flex-end; }

@media (min-width: 1200px) {
  .bn-head { align-items: flex-end; gap: 16px; flex-wrap: wrap; }
  .bn-h1 { font-size: 24px; line-height: 36px; }
  .bn-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
  .bn-list { gap: 10px; }
  .bn-card { gap: 10px; border-radius: 18px; }
  .bn-edit { gap: 12px; padding: 16px; border-radius: 20px; }
  .bn-h2 { font-size: 16px; line-height: 26px; }
  .bn-slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
}
</style>
