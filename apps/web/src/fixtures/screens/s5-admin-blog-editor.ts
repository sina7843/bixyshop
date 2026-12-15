// Sample data of pages/source/stage5/BlogDesktop.dc.html and BlogMobile.dc.html
const tools = [
  { icon: 'file', label: 'تیتر' },
  { icon: 'menu', label: 'فهرست' },
  { icon: 'external', label: 'پیوند' },
  { icon: 'image', label: 'تصویر' },
  { icon: 'info', label: 'نکته' },
]

export default {
  statusLabel: 'پیش‌نویس',
  cover: 'Articles/article-game-id-wide.png',
  title: 'آی‌دی پابجی را از کجا پیدا کنیم؟',
  titleHelp: '۳۳ نویسه',
  status: 'draft',
  states: [
    { value: 'draft', label: 'پیش‌نویس' },
    { value: 'scheduled', label: 'زمان‌بندی‌شده' },
    { value: 'published', label: 'منتشرشده' },
  ],
  publishAt: '۵ آبان، ۱۰:۰۰',
  category: 'guide',
  cats: [
    { value: 'guide', label: 'راهنمای خرید' },
    { value: 'kyc', label: 'احراز و پرداخت' },
    { value: 'tips', label: 'ترفند بازی' },
  ],
  onHome: true,
  slug: 'find-pubg-id',
  slugPrefix: 'bixyshop.ir/blog/',
  seoPath: 'bixyshop.ir › blog › ',
  seoTitle: 'آی‌دی پابجی را از کجا پیدا کنیم؟ | بیکسی‌شاپ',
  seoTitleHelp: '۴۶ از ۶۰ نویسه',
  metaDescription: 'آی‌دی بازی را در سه مرحله از پروفایل پابجی پیدا و کپی کنید تا یوسی به اکانت درست برسد.',
  metaHelp: '۸۷ از ۱۶۰ نویسه',
  game: 'pubg',
  games: [
    { value: 'pubg', label: 'PUBG Mobile' },
    { value: 'ff', label: 'Free Fire' },
    { value: 'none', label: 'بدون بازی' },
  ],
  related: [
    { t: 'فرق رویال پس و یوسی', on: true },
    { t: 'خرید برای چند اکانت در یک سبد', on: true },
    { t: 'چرا برای بعضی خریدها احراز لازم است؟', on: false },
  ],
  desktop: {
    crumbs: ['بلاگ', 'آی‌دی پابجی را از کجا پیدا کنیم؟'],
    saved: 'آخرین ذخیره ۲ دقیقه پیش، مریم',
    tools,
    body: [
      { type: 'p', text: 'آی‌دی پابجی همان شماره‌ای است که یوسی به آن واریز می‌شود. اگر یک رقم اشتباه باشد، بسته به اکانت دیگری می‌رسد؛ برای همین پیش از خرید آن را از داخل بازی کپی کنید.' },
      { type: 'h2', text: 'مرحله ۱: پروفایل را باز کنید' },
      { type: 'p', text: 'در صفحه اصلی بازی روی عکس پروفایل بزنید. آی‌دی زیر نام شما و کنار نماد کپی نوشته شده است.' },
      { type: 'image', text: 'تصویر: صفحه پروفایل بازی (برای افزودن بزنید)' },
      { type: 'h2', text: 'مرحله ۲: آی‌دی را کپی کنید' },
      { type: 'hint', text: 'متن این مرحله را اینجا بنویسید.' },
    ],
  },
  mobile: {
    crumbs: ['بلاگ', 'آی‌دی پابجی'],
    saved: 'ذخیره ۲ دقیقه پیش',
    editTabs: ['متن', 'انتشار', 'سئو', 'مرتبط'],
    tools, // D26: «جدول» removed; mobile shows the same five tools as before
    body: [
      { type: 'p', text: 'آی‌دی پابجی همان شماره‌ای است که یوسی به آن واریز می‌شود. اگر یک رقم اشتباه باشد، بسته به اکانت دیگری می‌رسد.' },
      { type: 'h2', text: 'مرحله ۱: پروفایل را باز کنید' },
      { type: 'p', text: 'در صفحه اصلی بازی روی عکس پروفایل بزنید. آی‌دی زیر نام شما نوشته شده است.' },
      { type: 'hint', text: 'متن این مرحله را اینجا بنویسید.' },
    ],
  },
}
