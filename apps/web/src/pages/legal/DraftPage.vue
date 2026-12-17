<script setup lang="ts">
// Legal and help drafts (/legal/terms|privacy|refund|delivery, /help), DECISIONS item 7 and BIXY-07 item 4.
// Reviewable drafts, NOT legal approval: each page lists how the system works today (facts of this build) and the
// points the approved text must decide. No legal obligation, retention period or publisher permission is claimed.
// Not designed yet (built from DS components); replace with the approved texts and the design when both exist.
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Button, StatusChip } from '@/ds'
import { useShell } from '@/lib/shell'

useShell({ tab: false, footer: 'both' })

interface Draft {
  title: string
  facts: string[]
  open: string[]
}
const drafts: Record<string, Draft> = {
  terms: {
    title: 'قوانین و مقررات',
    facts: [
      'بیکسی‌شاپ ارز و بسته‌های دیجیتال بازی را می‌فروشد؛ هر بسته فقط با تأیید مستند تأمین‌کننده، شرایط ناشر، منطقه و پذیرش درگاه پرداخت فروخته می‌شود.',
      'قیمت‌ها به تومان نمایش داده می‌شوند (هر تومان ۱۰ ریال) و پیش‌فاکتور تا زمان مشخص‌شده ثابت است.',
      'بسته‌ها به منطقه و سکوی مشخص‌شده محدودند؛ پیش از خرید، منطقه‌ی اکانت خود را بررسی کنید.',
      'بیکسی‌شاپ رمز اکانت بازی، رمز دوم بانکی، CVV2 یا کد یک‌بارمصرف بانک را هرگز نمی‌خواهد.',
      'برای برخی خریدها پیش از پرداخت احراز هویت لازم است.',
    ],
    open: ['شرایط ناشر هر بازی و محدودیت فروش مجدد', 'سن و اهلیت خریدار', 'مسئولیت در برابر محدودیت‌های اکانت از سوی ناشر', 'حل اختلاف و مرجع رسیدگی'],
  },
  privacy: {
    title: 'حریم خصوصی',
    facts: [
      'برای ورود فقط شماره‌ی موبایل و کد پیامکی لازم است.',
      'کد ملی فقط تا تصمیم درباره‌ی درخواست احراز، رمزگذاری‌شده نگه داشته می‌شود و پس از آن فقط چهار رقم آخر و یک اثر رمزنگاری‌شده می‌ماند.',
      'کد ملی و مدارک هویتی در گزارش‌ها، چت، ابزارهای تحلیل یا پیام‌های خطا قرار نمی‌گیرد.',
      'نسخه‌ای از داده‌های حساب، سفارش‌ها، تیکت‌ها و کیف پول را از «حساب من، اطلاعات حساب» دریافت کنید.',
      'درخواست حذف داده‌ها از همان صفحه ثبت می‌شود و همکار پشتیبانی آن را بررسی می‌کند.',
    ],
    open: ['مدت نگهداری هر نوع داده (سفارش، پرداخت، احراز، تیکت)', 'داده‌هایی که قانون نگه‌داشتنشان را لازم می‌داند', 'محل نگهداری داده‌ها و سرویس‌دهنده‌ها', 'روند اطلاع‌رسانی رخداد امنیتی'],
  },
  refund: {
    title: 'بازگشت وجه',
    facts: [
      'بازگشت وجه را همکار بررسی می‌کند و همکار مالی دیگری تأیید می‌کند.',
      'مبلغ تأییدشده به کیف پول حساب برمی‌گردد.',
      'پرداختی که پس از لغو یا انقضای سفارش تأیید شود، خودکار برای بازگشت وجه ثبت می‌شود.',
    ],
    open: ['بازگشت‌پذیری کالای دیجیتال تحویل‌شده', 'برداشت از کیف پول یا بازگشت به کارت', 'مهلت درخواست و هزینه‌ها'],
  },
  delivery: {
    title: 'تحویل سفارش',
    facts: [
      'زمان تقریبی تحویل هر بسته پیش از پرداخت روی صفحه‌ی بازی نمایش داده می‌شود.',
      'کدها پس از تأیید پرداخت از سوی درگاه تحویل می‌شوند و فقط یک بار نمایش داده می‌شوند.',
      'شارژ با آی‌دی بازیکن را همکار انجام می‌دهد؛ سفارش پیش از تأیید پرداخت و احراز لازم تحویل نمی‌شود.',
      'اگر تحویل از زمان اعلام‌شده بگذرد، به همکاران هشدار داده می‌شود و از «پشتیبانی» پیگیری کنید.',
    ],
    open: ['تعهد زمانی تحویل برای هر روش', 'مسئولیت آی‌دی یا منطقه‌ی اشتباه', 'محدودیت‌های منطقه‌ای ناشر'],
  },
  help: {
    title: 'راهنما و پرسش‌های پرتکرار',
    facts: [
      'ساعت پاسخ‌گویی پشتیبانی در صفحه‌ی «تماس با ما» آمده است؛ تیکت در همه‌ی ساعت‌ها ثبت می‌شود.',
      'پاسخ تیکت را پس از ورود دوباره در «حساب من، پشتیبانی» می‌بینید.',
      'وضعیت سفارش و ردیف‌های آن در «سفارش‌ها» به‌روز می‌شود.',
    ],
    open: ['پرسش‌های پرتکرار تأییدشده'],
  },
}
const route = useRoute()
const doc = computed(() => drafts[String(route.params.doc ?? 'help')] ?? drafts.help!)
</script>

<template>
  <main class="draft">
    <StatusChip tone="warn" icon="clock">پیش‌نویس، در انتظار تأیید</StatusChip>
    <h1 class="draft__title">{{ doc.title }}</h1>
    <p class="draft__text">این متن پیش‌نویسی برای بررسی است و تأیید حقوقی ندارد. فقط شیوه‌ی کار فعلی سامانه را توضیح می‌دهد؛ متن نهایی پس از بررسی حقوقی منتشر می‌شود. تا آن زمان برای هر پرسش با پشتیبانی در تماس باشید.</p>
    <section class="draft__section" aria-labelledby="draft-facts">
      <h2 id="draft-facts" class="draft__h2">شیوه‌ی کار فعلی</h2>
      <ul class="draft__list">
        <li v-for="f in doc.facts" :key="f">{{ f }}</li>
      </ul>
    </section>
    <section class="draft__section" aria-labelledby="draft-open">
      <h2 id="draft-open" class="draft__h2">در انتظار تصمیم و بررسی حقوقی</h2>
      <ul class="draft__list">
        <li v-for="o in doc.open" :key="o">{{ o }}</li>
      </ul>
    </section>
    <Button variant="secondary" icon="chat" to="/contact">تماس با پشتیبانی</Button>
  </main>
</template>

<style scoped>
.draft { width: 100%; max-width: 720px; margin: 0 auto; box-sizing: border-box; display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-4); padding: var(--space-8) var(--space-4); }
.draft__title { margin: 0; font-size: 24px; line-height: 36px; font-weight: 900; }
.draft__text { margin: 0; font-size: 15px; line-height: 28px; color: var(--fg-2); }
.draft__section { display: flex; flex-direction: column; gap: var(--space-2); }
.draft__h2 { margin: 0; font-size: 17px; line-height: 28px; font-weight: 800; }
.draft__list { margin: 0; padding-inline-start: 20px; font-size: 14.5px; line-height: 27px; color: var(--fg-2); }
</style>
