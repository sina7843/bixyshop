<script setup lang="ts">
import BxPicture from '@/ds/_Picture.vue'
import { ref } from 'vue'
import { Button, KeyValueList, Select, TextField } from '@/ds'
import { useScreenData } from '@/fixtures'
import { asset } from '@/lib/assets'
import { useShell } from '@/lib/shell'
import { isDesktop } from '@/lib/viewport'
import { copied, toast } from '@/lib/toast'
import { errorMessage } from '@/lib/api'
import { faDigits } from '@/lib/format'
import { contactSend } from '@/lib/support'
import { openChat } from '@/lib/chat'

// ST-02: the page and its form are static and render without fixtures. Phone, hours and email are admin-panel
// values (BIXY-02 texts): only the boards' samples exist, so the info list shows with fixtures only.
const fx = useScreenData<typeof import('@/fixtures/screens/s4-contact').default>('s4-contact')
// D32: order follow-up belongs to the panel support (help line under the field), not to this form.
const subjects = ['پرداخت و کیف پول', 'احراز هویت', 'همکاری', 'سایر']

useShell(() => ({ nav: 'تماس با ما', tab: false, footer: 'both', cartCount: fx.value?.cartCount ?? null }))

const name = ref('')
const contact = ref('')
const subject = ref('')
const message = ref('')
const tried = ref(false)
const sending = ref(false)

// The boards draw no error state: this wording is a placeholder until the design gives one.
const requiredError = 'این بخش را پر کنید'
const err = (v: string) => (tried.value && !v.trim() ? requiredError : undefined)

// BIXY-06: the offline / guest message becomes a durable ticket with a tracking number (works without live chat).
async function send() {
  tried.value = true
  if (!contact.value.trim() || !message.value.trim() || sending.value) return
  sending.value = true
  try {
    const { ticket } = await contactSend({ name: name.value.trim(), contact: contact.value.trim(), subject: subject.value, message: message.value.trim() })
    toast(`پیام شما با شماره پیگیری ${faDigits(ticket.number)} ثبت شد. ${ticket.hoursNote}`)
    name.value = contact.value = subject.value = message.value = ''
    tried.value = false
  } catch (e) {
    toast(errorMessage(e), 'err')
  } finally {
    sending.value = false
  }
}

// V-05: the guest/member live chat (SupportAdapter, lib/chat.ts).
const startChat = () => openChat()
</script>

<template>
  <main class="contact">
    <div class="contact__title">
      <h1>تماس با ما</h1>
      <p>سؤال یا مشکلی دارید؟ سریع‌ترین راه، گفت‌وگوی آنلاین است.</p>
    </div>

    <div class="contact__cols">
      <div class="contact__side">
        <section class="contact__chat" aria-label="گفت‌وگوی آنلاین">
          <BxPicture class="contact__chat-icon" :src="asset('Icons/icon-support.png')" alt="" />
          <div class="contact__chat-text">
            <b>گفت‌وگوی آنلاین</b>
            <span>{{ isDesktop ? 'برای مهمان و عضو، بدون نیاز به ورود.' : 'برای مهمان و عضو، بدون نیاز به ورود' }}</span>
          </div>
          <Button variant="secondary" icon="chat" @click="startChat">{{ isDesktop ? 'شروع گفت‌وگو' : 'شروع' }}</Button>
        </section>

        <section class="contact__card contact__info" aria-label="اطلاعات تماس">
          <KeyValueList v-if="fx" @copy="copied" :items="fx.info" />
          <p class="contact__note">برای پیگیری یک سفارش، از «پشتیبانی» در پنل خودتان تیکت بزنید تا شماره سفارش همراهش برود.</p>
        </section>
      </div>

      <section class="contact__card contact__form" aria-labelledby="contact-form-title">
        <h2 id="contact-form-title">فرم پیام</h2>
        <form novalidate @submit.prevent>
          <div class="contact__pair">
            <TextField v-model:value="name" label="نام" placeholder="نام شما" :input-props="{ name: 'name', autocomplete: 'name' }" />
            <TextField v-model:value="contact" label="موبایل یا ایمیل" placeholder="برای پاسخ" dir="ltr" required :error="err(contact)" :input-props="{ name: 'contact' }" />
          </div>
          <div class="contact__subject">
            <Select v-model:value="subject" label="موضوع" placeholder="انتخاب کنید" :options="subjects" />
            <div class="bx-field__help"><span>برای پیگیری سفارش از <RouterLink class="contact__link" to="/account/support">پشتیبانی حساب کاربری</RouterLink> پیام بدهید.</span></div>
          </div>
          <TextField v-model:value="message" label="پیام" placeholder="پیامتان را بنویسید" multiline :rows="isDesktop ? 5 : 4" required :error="err(message)" :input-props="{ name: 'message' }" />
          <div class="contact__submit">
            <span v-if="isDesktop" class="contact__note">شماره، ساعت پاسخ‌گویی و متن این صفحه از پنل مدیر تنظیم می‌شوند. مقادیر فعلی نمونه‌اند.</span>
            <Button variant="primary" size="lg" icon="send" :block="!isDesktop" :loading="sending" @click="send">ارسال پیام</Button>
          </div>
        </form>
      </section>
    </div>

    <p v-if="!isDesktop" class="contact__note contact__note--center">شماره، ساعت پاسخ‌گویی و متن این صفحه از پنل مدیر تنظیم می‌شوند. مقادیر فعلی نمونه‌اند.</p>
  </main>
</template>

<style scoped>
.contact {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: var(--space-4) var(--space-4) var(--space-8);
}
.contact__title {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
h1 {
  margin: 0;
  font-size: 24px;
  line-height: 36px;
  font-weight: 900;
}
.contact__title p {
  margin: 0;
  font-size: 13px;
  line-height: 22px;
  color: var(--fg-2);
}
.contact__cols,
.contact__side {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
.contact__chat {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: var(--space-4);
  background: var(--surface);
  border: 1.5px solid var(--brand);
  border-radius: 20px;
}
.contact__chat-icon {
  width: 56px;
  height: 56px;
  object-fit: contain;
  flex: none;
}
.contact__chat-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex-grow: 1;
  min-width: 0;
}
.contact__chat-text b {
  font-size: 15px;
  line-height: 24px;
  font-weight: 800;
}
.contact__chat-text span {
  font-size: 12px;
  line-height: 18px;
  color: var(--fg-3);
}
.contact__card {
  display: flex;
  flex-direction: column;
  padding: var(--space-4);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 20px;
  min-width: 0;
}
.contact__info {
  gap: 10px;
}
.contact__form,
.contact__form form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
h2 {
  margin: 0;
  font-size: 18px;
  line-height: 28px;
  font-weight: 800;
}
.contact__subject {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.contact__link {
  color: var(--brand-fg);
  font-weight: 700;
}
@media (hover: hover) {
  .contact__link:hover {
    text-decoration-thickness: 2px;
  }
}
.contact__pair {
  display: contents;
}
.contact__note {
  margin: 0;
  font-size: 12px;
  line-height: 20px;
  color: var(--fg-3);
}
.contact__note--center {
  text-align: center;
}

@media (min-width: 1200px) {
  .contact {
    width: 100%;
    max-width: 1200px;
    box-sizing: border-box;
    margin: 0 auto;
    padding: var(--space-8) var(--space-8) 64px;
    gap: 24px;
  }
  h1 {
    font-size: 28px;
    line-height: 42px;
  }
  .contact__title p {
    font-size: 14px;
    line-height: 24px;
  }
  .contact__cols {
    flex-direction: row;
    flex-wrap: wrap;
    gap: 24px;
    align-items: flex-start;
  }
  .contact__side {
    flex: 1 1 340px;
    gap: 16px;
  }
  .contact__chat {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 24px;
    border-radius: 24px;
  }
  .contact__chat-icon {
    width: 72px;
    height: 72px;
  }
  .contact__chat-text {
    display: contents;
  }
  .contact__chat-text b {
    font-size: 17px;
    line-height: 26px;
  }
  .contact__chat-text span {
    font-size: 13px;
    line-height: 22px;
    color: var(--fg-2);
  }
  .contact__card {
    padding: 24px;
    border-radius: 24px;
  }
  .contact__form {
    flex: 999 1 560px;
    padding: 28px;
  }
  .contact__form,
  .contact__form form {
    gap: 16px;
  }
  h2 {
    font-size: 20px;
    line-height: 30px;
  }
  .contact__pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    align-items: start;
  }
  .contact__submit {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }
}
</style>
