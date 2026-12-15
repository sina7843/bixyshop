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
  // F-UI-12 (c): the «پرسش‌های رایج» and «متن صفحه‌ها» tabs (no design board yet; DESIGN REVIEW NEEDED).
  faq: [
    { q: 'سفارشم چقدر طول می‌کشد؟', a: 'زمان انجام به بازی و بسته بستگی دارد. وضعیت هر ردیف را در جزئیات سفارش می‌بینید.' },
    { q: 'اگر سفارش انجام نشود چه می‌شود؟', a: 'مبلغ آن ردیف به کیف پول شما برمی‌گردد و در خرید بعدی قابل استفاده است.' },
    { q: 'چرا برای این خرید احراز خواسته شد؟', a: 'وقتی مبلغ یک خرید یا مجموع خریدهای حساب از سقف تعیین‌شده بگذرد، احراز لازم می‌شود.' },
  ],
  pages: [
    { title: 'درباره ما', where: 'پانویس، صفحه درباره ما', body: 'بیکسی‌شاپ فروشگاه شارژ بازی و گیفت‌کارت است. هر سفارش را همکاران ما انجام می‌دهند و وضعیت هر اکانت را جدا می‌بینید.' },
    { title: 'ساعت پاسخ‌گویی', where: 'تماس با ما، پشتیبانی', body: 'هر روز ۹ تا ۲۴ (نمونه). پاسخ تیکت را با پیامک هم خبر می‌دهیم.' },
    { title: 'متن پانویس', where: 'پایین همه‌ی صفحه‌های فروشگاه', body: 'خرید امن با کیف پول و درگاه بانکی.' },
  ],
  canned: [
    { title: 'ردیف در صف است', state: 'تأییدشده', tone: 'ok', body: 'ردیف شما در صف انجام است؛ وضعیتش را در جزئیات سفارش هم می‌بینید.', meta: 'مریم، ۲ هفته پیش' },
    { title: 'برگشت وجه انجام شد', state: 'تأییدشده', tone: 'ok', body: 'مبلغ این ردیف به کیف پول شما برگشت و در خرید بعدی قابل استفاده است.', meta: 'مریم، ۲ هفته پیش' },
    { title: 'آی‌دی را بررسی کنید', state: 'منتظر تأیید', tone: 'warn', body: 'آی‌دی واردشده در بازی پیدا نشد. آی‌دی درست را در همین تیکت بفرستید.', meta: 'سارا، دیروز' },
  ],
} as const
