<script setup lang="ts">
// s5-admin-texts-sms: texts and SMS (stage5/TextsMobile.dc.html, stage5/TextsDesktop.dc.html). Requirements A13, A16.
import { ref, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import FormDialog from '@/components/FormDialog.vue'
import PageState from '@/components/PageState.vue'
import { Button, ConfirmDialog, IconButton, StatusChip, Switch, Tabs, TextField } from '@/ds'
import { fixturesOn, useScreen } from '@/fixtures'
import { isDesktop } from '@/lib/viewport'
import { notConnected } from '@/lib/toast'

const { data: fx, state: screen, retry } = useScreen<typeof import('@/fixtures/screens/s5-admin-texts-sms').default>('s5-admin-texts-sms')

// Local edit state, seeded once from the screen data.
const tab = ref(0)
const send = ref<boolean[]>()
const opt = ref<boolean[]>()
const text = ref<string>()
watchEffect(() => {
  if (!fx.value) return
  send.value ??= fx.value.events.map((e) => e.send)
  opt.value ??= fx.value.events.map((e) => e.opt)
  text.value ??= fx.value.template.text
})

const saving = ref(false)
function save() {
  // API: PUT /admin/sms/templates/:event (text, event switches); the server validates variables and marks the text approved.
  notConnected('TextsSmsPage:save')
}
const testing = ref(false)
function sendTest() {
  // API: POST /admin/sms/templates/:event/test sends the text to the signed-in admin's phone.
  notConnected('TextsSmsPage:sendTest')
}
// API: GET /admin/sms/templates/:event/preview returns the rendered preview and the length note for the edited text.

// F-UI-03 «متن آماده‌ی جدید» (BIXY-06 wires it). Review: ?fixture=design&open=canned
const route = useRoute()
// F-UI-12 (c): «پرسش‌های رایج» and «متن صفحه‌ها» tabs, editable lists (BIXY-02). Review: ?fixture=design&tab=2 | 3
if (fixturesOn && (route.query.tab === '2' || route.query.tab === '3')) tab.value = Number(route.query.tab)
const entry = ref<{ kind: 'faq' | 'page'; index: number; title: string; body: string } | null>(null)
const removingFaq = ref<number | null>(null)
function editEntry(kind: 'faq' | 'page', index: number) {
  const src = kind === 'faq' ? fx.value?.faq[index] : fx.value?.pages[index]
  entry.value = { kind, index, title: src ? ('q' in src ? src.q : src.title) : '', body: src ? ('a' in src ? src.a : src.body) : '' }
}
function saveEntry() {
  // API: PUT /admin/content/faq/:id | POST /admin/content/faq | PUT /admin/content/pages/:key
  const kind = entry.value?.kind
  entry.value = null
  notConnected(kind === 'faq' ? 'TextsSmsPage:ذخیره پرسش' : 'TextsSmsPage:ذخیره متن صفحه')
}
function removeFaq() {
  removingFaq.value = null
  notConnected('TextsSmsPage:حذف پرسش')
}
const cannedOpen = ref(fixturesOn && route.query.open === 'canned')
const canned = ref({ title: '', body: '' })
const cannedError = ref<{ title?: string; body?: string }>({})
function newCanned() {
  canned.value = { title: '', body: '' }
  cannedError.value = {}
  cannedOpen.value = true
}
function saveCanned() {
  cannedError.value = {
    title: canned.value.title.trim() ? undefined : 'عنوان را بنویسید.',
    body: canned.value.body.trim() ? undefined : 'متن را بنویسید.',
  }
  if (cannedError.value.title || cannedError.value.body) return
  // API: POST /admin/canned-texts { title, body } (docs/stage-notes/BIXY-06.md)
  cannedOpen.value = false
  notConnected('TextsSmsPage:ذخیره متن آماده')
}
</script>

<template>
  <main v-if="fx && send && opt" class="adm-page">
    <div class="tx-head">
      <div class="tx-head__text">
        <h1>متن‌ها و پیامک‌ها</h1>
        <p v-if="isDesktop">فقط متن‌های تأییدشده به مشتری نشان داده یا فرستاده می‌شوند.</p>
        <p v-else>فقط متن‌های تأییدشده به مشتری می‌رسند.</p>
      </div>
      <Tabs v-if="isDesktop" v-model:active="tab" :items="[...fx.tabsTop]" />
    </div>
    <Tabs v-if="!isDesktop" v-model:active="tab" :items="[...fx.tabsTop]" />

    <div v-if="tab === 0" class="tx-grid">
      <section class="tx-card tx-events" aria-labelledby="tx-events-h">
        <h2 id="tx-events-h">رویدادهایی که پیامک می‌فرستند</h2>
        <template v-if="isDesktop">
          <div class="tx-table" tabindex="0" role="region" aria-label="جدول رویدادهای پیامک، با اسکرول افقی">
            <table>
              <thead>
                <tr>
                  <th scope="col">رویداد</th>
                  <th scope="col">ارسال</th>
                  <th scope="col">مشتری می‌تواند خاموش کند</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(e, i) in fx.events" :key="e.name" :class="{ 'is-selected': e.selected }">
                  <td>
                    <b>{{ e.name }}</b>
                    <div class="tx-table__note">{{ e.note }}</div>
                  </td>
                  <td><Switch v-model:checked="send[i]" :label="send[i] ? 'روشن' : 'خاموش'" :disabled="e.locked" /></td>
                  <td><Switch v-model:checked="opt[i]" :label="opt[i] ? 'بله' : 'خیر'" :disabled="e.locked" /></td>
                </tr>
              </tbody>
            </table>
          </div>
          <span class="tx-events__note">کد ورود همیشه فرستاده می‌شود. هر رویدادی که «خاموش‌کردن» آن بسته باشد، در صفحه حساب مشتری قفل نمایش داده می‌شود. سرویس پیامک: منتظر تأیید فنی.</span>
        </template>
        <template v-else>
          <div v-for="(e, i) in fx.events" :key="e.name" class="tx-event">
            <div class="tx-event__row">
              <span class="tx-event__text"><b>{{ e.name }}</b><small>{{ e.note }}</small></span>
              <Switch v-model:checked="send[i]" label="" :aria-label="`ارسال پیامک: ${e.name}`" :disabled="e.locked" />
            </div>
            <span class="tx-event__opt">مشتری می‌تواند خاموش کند: <b>{{ opt[i] ? 'بله' : 'خیر' }}</b></span>
          </div>
        </template>
      </section>

      <section class="tx-card tx-tpl" aria-labelledby="tx-tpl-h">
        <div class="tx-row">
          <h2 id="tx-tpl-h">{{ fx.template.title }}</h2>
          <StatusChip :tone="fx.template.tone" size="sm" icon="check-circle">{{ fx.template.state }}</StatusChip>
        </div>
        <TextField v-model:value="text" label="متن پیامک" multiline :rows="4" :help="fx.template.help" />
        <div class="tx-vars">
          <span v-if="isDesktop" class="tx-vars__label">افزودن متغیر:</span>
          <button v-for="v in fx.vars" :key="v" type="button" class="tx-var" @click="text = (text ?? '') + v">{{ v }}</button>
        </div>
        <div v-if="isDesktop" class="tx-preview">
          <span>پیش‌نمایش</span>
          <p>{{ fx.template.preview }}</p>
        </div>
        <div v-if="isDesktop" class="tx-actions">
          <Button variant="ghost" size="sm" icon="send" :loading="testing" @click="sendTest">ارسال آزمایشی به من</Button>
          <Button variant="primary" size="sm" icon="check" :loading="saving" @click="save">ذخیره و تأیید</Button>
        </div>
        <Button v-else variant="primary" block icon="check" :loading="saving" @click="save">ذخیره و تأیید</Button>
      </section>
    </div>

    <!-- The boards show the canned texts under the first tab too; the second tab narrows to them. -->
    <section v-if="tab < 2" class="tx-canned" aria-labelledby="tx-canned-h">
      <div class="tx-row">
        <div class="tx-canned__head">
          <h2 id="tx-canned-h">متن‌های آماده پشتیبانی</h2>
          <span v-if="isDesktop">همکاران در تیکت با یک کلیک از این‌ها استفاده می‌کنند. متن‌ها نمونه‌اند.</span>
        </div>
        <Button @click="newCanned" :variant="isDesktop ? 'secondary' : 'ghost'" :size="isDesktop ? 'sm' : 'md'" icon="plus">متن جدید</Button>
      </div>
      <div class="tx-canned__list">
        <div v-for="c in fx.canned" :key="c.title" class="tx-text">
          <div class="tx-text__head">
            <b>{{ c.title }}</b>
            <StatusChip :tone="c.tone" size="sm">{{ c.state }}</StatusChip>
          </div>
          <p>{{ c.body }}</p>
          <span v-if="isDesktop" class="tx-text__meta">{{ c.meta }}</span>
        </div>
      </div>
    </section>

    <section v-if="tab === 2" class="tx-canned" aria-labelledby="tx-faq-h">
      <!-- DESIGN REVIEW NEEDED: F-UI-12 (c) FAQ tab -->
      <div class="tx-row">
        <div class="tx-canned__head">
          <h2 id="tx-faq-h">پرسش‌های رایج سایت</h2>
          <span v-if="isDesktop">در صفحه پشتیبانی و پایین صفحه‌ها نمایش داده می‌شوند. پرسش‌های هر بازی در صفحه همان بازی است.</span>
        </div>
        <Button :variant="isDesktop ? 'secondary' : 'ghost'" :size="isDesktop ? 'sm' : 'md'" icon="plus" @click="editEntry('faq', -1)">پرسش تازه</Button>
      </div>
      <div class="tx-canned__list">
        <div v-for="(f, i) in fx.faq" :key="f.q" class="tx-text">
          <div class="tx-text__head">
            <b>{{ f.q }}</b>
            <span class="tx-text__acts">
              <IconButton icon="edit" :label="`ویرایش پرسش ${f.q}`" variant="ghost" size="sm" @click="editEntry('faq', i)" />
              <IconButton icon="trash" :label="`حذف پرسش ${f.q}`" variant="ghost" size="sm" @click="removingFaq = i" />
            </span>
          </div>
          <p>{{ f.a }}</p>
        </div>
      </div>
    </section>

    <section v-if="tab === 3" class="tx-canned" aria-labelledby="tx-pages-h">
      <!-- DESIGN REVIEW NEEDED: F-UI-12 (c) page texts tab -->
      <div class="tx-row">
        <div class="tx-canned__head">
          <h2 id="tx-pages-h">متن صفحه‌ها</h2>
          <span v-if="isDesktop">متن‌های ثابت فروشگاه، و محتوای صفحه اصلی و صفحه‌ی هر بازی.</span>
        </div>
      </div>
      <div class="tx-canned__list">
        <div class="tx-text">
          <div class="tx-text__head">
            <b>صفحه اصلی</b>
            <Button variant="ghost" size="sm" icon-end="chevron-left" :to="{ name: 'admin-home-picks' }">ویرایش</Button>
          </div>
          <p>«پرفروش‌ها» (خودکار یا دستی) و «پیشنهاد ویژه».</p>
        </div>
        <div class="tx-text">
          <div class="tx-text__head">
            <b>صفحه هر بازی</b>
            <Button variant="ghost" size="sm" icon-end="chevron-left" :to="{ name: 'admin-game-content', params: { gameSlug: 'pubg-mobile' } }">ویرایش</Button>
          </div>
          <p>معرفی، راهنمای خرید، پرسش‌های رایج و سئوی هر بازی.</p>
        </div>
        <div v-for="(p, i) in fx.pages" :key="p.title" class="tx-text">
          <div class="tx-text__head">
            <b>{{ p.title }}</b>
            <IconButton icon="edit" :label="`ویرایش ${p.title}`" variant="ghost" size="sm" @click="editEntry('page', i)" />
          </div>
          <p>{{ p.body }}</p>
          <span class="tx-text__meta">{{ p.where }}</span>
        </div>
      </div>
    </section>
  </main>
  <template v-if="fx">
    <FormDialog v-if="entry" :title="entry.kind === 'faq' ? (entry.index < 0 ? 'پرسش تازه' : 'ویرایش پرسش') : `ویرایش ${entry.title}`" submit-label="ذخیره" @submit="saveEntry" @close="entry = null">
      <TextField v-model:value="entry.title" :label="entry.kind === 'faq' ? 'پرسش' : 'عنوان'" required :read-only="entry.kind === 'page'" />
      <TextField v-model:value="entry.body" :label="entry.kind === 'faq' ? 'پاسخ' : 'متن'" required multiline :rows="4" />
    </FormDialog>
    <ConfirmDialog v-if="removingFaq !== null && fx.faq[removingFaq]" title="حذف این پرسش؟" confirm-label="حذف" danger @confirm="removeFaq" @cancel="removingFaq = null">
      «{{ fx.faq[removingFaq]!.q }}» از پرسش‌های رایج سایت برداشته می‌شود.
    </ConfirmDialog>
    <!-- DESIGN REVIEW NEEDED: F-UI-03 -->
    <FormDialog v-if="cannedOpen" title="متن آماده‌ی جدید" submit-label="ذخیره متن" @submit="saveCanned" @close="cannedOpen = false">
      <TextField v-model:value="canned.title" label="عنوان" required :error="cannedError.title" />
      <TextField v-model:value="canned.body" label="متن" required multiline :rows="4" :error="cannedError.body" help="متن پیش از استفاده در تیکت‌ها تأیید می‌شود." />
      <div class="tx-vars tx-vars--form" role="group" aria-label="افزودن متغیر">
        <span class="tx-vars__label">افزودن متغیر:</span>
        <button v-for="v in fx.vars" :key="v" type="button" class="tx-var" @click="canned.body = canned.body + v">{{ v }}</button>
      </div>
    </FormDialog>
  </template>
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
p {
  margin: 0;
}
.tx-head,
.tx-head__text {
  display: flex;
  flex-direction: column;
}
.tx-head__text p {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}
.tx-grid {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.tx-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
}
.tx-events {
  gap: 4px;
}
.tx-events h2 {
  margin-bottom: 6px;
}
.tx-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tx-event {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.tx-event__row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.tx-event__text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
}
.tx-event__text b {
  font-size: 13.5px;
  font-weight: 800;
}
.tx-event__text small {
  font-size: 11.5px;
  color: var(--fg-3);
}
.tx-event__opt {
  font-size: 11.5px;
  color: var(--fg-2);
}
.tx-vars {
  display: flex;
  gap: 6px;
  overflow-x: auto;
}
.tx-var {
  flex: none;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px dashed var(--line-strong);
  background: var(--surface-2);
  color: var(--brand-fg);
  font: inherit;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
}
.tx-text__acts {
  display: flex;
  flex: none;
}
.tx-vars--form {
  align-items: center;
  flex-wrap: wrap;
  overflow-x: visible;
  gap: 14px 6px;
}
.tx-vars--form .tx-vars__label {
  font-size: 12px;
  color: var(--fg-3);
}
/* 44px hit area around the 30px chip */
.tx-vars--form .tx-var {
  position: relative;
}
.tx-vars--form .tx-var::before {
  content: '';
  position: absolute;
  inset: -7px 0;
}
.tx-canned {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.tx-canned__head {
  display: flex;
  flex-direction: column;
}
.tx-canned__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tx-text {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
}
.tx-text__head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.tx-text__head b {
  flex-grow: 1;
  font-size: 13px;
  font-weight: 800;
}
.tx-text p {
  font-size: 12.5px;
  line-height: 21px;
  color: var(--fg-2);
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
  .tx-head {
    flex-direction: row;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }
  .tx-head__text {
    gap: 2px;
  }
  .tx-head__text p {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }
  .tx-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }
  .tx-card {
    padding: 16px;
    border-radius: 20px;
  }
  .tx-events {
    gap: 10px;
  }
  .tx-events h2 {
    margin-bottom: 0;
  }
  .tx-tpl {
    gap: 12px;
  }
  .tx-table {
    overflow-x: auto;
  }
  table {
    width: 100%;
    min-width: 520px;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 13px;
    line-height: 20px;
  }
  th {
    text-align: start;
    padding: 8px 12px;
    background: var(--surface-2);
    color: var(--fg-2);
    font-size: 12px;
    font-weight: 800;
  }
  th:first-child {
    border-radius: 0 10px 10px 0;
  }
  th:last-child {
    border-radius: 10px 0 0 10px;
  }
  td {
    padding: 8px 12px;
    border-bottom: 1px solid var(--line);
  }
  td b {
    font-weight: 800;
  }
  tr.is-selected {
    background: var(--brand-soft);
  }
  .tx-table__note {
    font-size: 11.5px;
    color: var(--fg-3);
  }
  .tx-events__note {
    font-size: 11.5px;
    line-height: 18px;
    color: var(--fg-3);
  }
  .tx-vars {
    align-items: center;
    flex-wrap: wrap;
    overflow-x: visible;
  }
  .tx-vars__label {
    font-size: 12px;
    color: var(--fg-3);
  }
  .tx-preview {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 12px;
    border-radius: 14px;
    background: var(--surface-2);
  }
  .tx-preview span {
    font-size: 11.5px;
    font-weight: 700;
    color: var(--fg-3);
  }
  .tx-preview p {
    font-size: 13px;
    line-height: 22px;
  }
  .tx-actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
  .tx-canned {
    gap: 10px;
    padding: 16px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 20px;
  }
  .tx-canned__head span {
    font-size: 12px;
    color: var(--fg-3);
  }
  .tx-canned__list {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }
  .tx-text {
    background: var(--surface-2);
    border: 0;
  }
  .tx-text__meta {
    font-size: 11px;
    color: var(--fg-3);
  }
}
</style>
