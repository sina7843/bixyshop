// s5-admin-texts-sms: sample data of stage5/TextsMobile.dc.html and stage5/TextsDesktop.dc.html.
export default {
  tabsTop: ['پیامک‌ها', 'متن‌های آماده', 'پرسش‌های رایج', 'متن صفحه‌ها'],
  events: [
    { name: 'کد ورود', note: 'همیشه فرستاده می‌شود', send: true, opt: false, locked: true, selected: false },
    { name: 'ثبت و پرداخت سفارش', note: 'بعد از تأیید پرداخت', send: true, opt: false, locked: false, selected: false },
    { name: 'انجام هر ردیف', note: 'برای هر اکانت جدا', send: true, opt: false, locked: false, selected: true },
    { name: 'نیازمند پیگیری یا تأخیر', note: '', send: true, opt: false, locked: false, selected: false },
    { name: 'برگشت وجه به کیف پول', note: '', send: true, opt: false, locked: false, selected: false },
    { name: 'نتیجه احراز', note: 'تأیید، اصلاح یا رد', send: true, opt: false, locked: false, selected: false },
    { name: 'پاسخ تیکت', note: '', send: true, opt: true, locked: false, selected: false },
    { name: 'پیشنهادها و تخفیف‌ها', note: 'تبلیغاتی', send: false, opt: true, locked: false, selected: false },
  ],
  template: {
    title: 'قالب: انجام هر ردیف',
    state: 'تأییدشده',
    tone: 'ok',
    text: 'بیکسی‌شاپ: ردیف {ردیف} سفارش {شماره سفارش} ({بسته}) انجام شد. جزئیات در حساب شما.',
    help: '۶۸ نویسه، ۱ پیامک',
    preview: 'بیکسی‌شاپ: ردیف ۲ سفارش 1042 (325 یوسی) انجام شد. جزئیات در حساب شما.',
  },
  vars: ['{شماره سفارش}', '{ردیف}', '{بسته}', '{مبلغ}'],
  canned: [
    { title: 'ردیف در صف است', state: 'تأییدشده', tone: 'ok', body: 'ردیف شما در صف انجام است؛ وضعیتش را در جزئیات سفارش هم می‌بینید.', meta: 'مریم، ۲ هفته پیش' },
    { title: 'برگشت وجه انجام شد', state: 'تأییدشده', tone: 'ok', body: 'مبلغ این ردیف به کیف پول شما برگشت و در خرید بعدی قابل استفاده است.', meta: 'مریم، ۲ هفته پیش' },
    { title: 'آی‌دی را بررسی کنید', state: 'منتظر تأیید', tone: 'warn', body: 'آی‌دی واردشده در بازی پیدا نشد. آی‌دی درست را در همین تیکت بفرستید.', meta: 'سارا، دیروز' },
  ],
} as const
