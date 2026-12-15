// Sample data of the design boards stage4/ArticleMobile.dc.html and ArticleDesktop.dc.html (same data on both).
type Block =
  | { type: 'p' | 'h2'; text: string }
  | { type: 'notice'; tone: 'warn'; title: string; text: string }
  // D26: inline image; width/height are the file's pixels, so the box keeps its ratio before the image loads
  | { type: 'image'; src: string; alt: string; caption?: string; width: number; height: number }

const body: Block[] = [
  { type: 'p', text: 'برای خرید یوسی فقط به آی‌دی عددی اکانت نیاز داریم، نه رمز و نه نام کاربری. در این راهنما می‌بینید آی‌دی کجاست و چطور درست واردش کنید.' },
  { type: 'h2', text: '۱. پروفایل را باز کنید' },
  { type: 'p', text: 'بازی را باز کنید و روی تصویر پروفایل در بالای صفحه اصلی بزنید.' },
  { type: 'h2', text: '۲. عدد زیر نام را کپی کنید' },
  { type: 'p', text: 'زیر نام شما یک عدد چندرقمی هست. کنارش دکمه کپی را بزنید و همان را در فرم آی‌دی بچسبانید.' },
  { type: 'notice', tone: 'warn', title: 'نام کاربری آی‌دی نیست', text: 'بسته فقط با آی‌دی عددی انجام می‌شود. اگر نام کاربری بدهید، سفارش در صف پیگیری می‌ماند.' },
  { type: 'h2', text: 'اگر آی‌دی را اشتباه وارد کنم؟' },
  { type: 'p', text: 'بعد از ثبت سفارش ویرایش مستقیم ندارید. فوراً از «پشتیبانی» درخواست اصلاح بدهید تا پیش از انجام، ردیف اصلاح شود.' },
]

// D26 review state (`?fixture=design&state=inline-image`): the same article with one inline image after step 1.
// The default design article (the board) stays unchanged.
const inlineImageBody: Block[] = [
  ...body.slice(0, 3),
  { type: 'image', src: 'Articles/article-topup-wide.png', alt: 'تصویر نمونه‌ی شارژ یوسی PUBG Mobile', caption: 'آی‌دی عددی زیر نام شما در صفحه پروفایل است.', width: 960, height: 540 },
  ...body.slice(3),
]

export default {
  cartCount: 0,
  crumb: 'آی‌دی پابجی',
  category: 'راهنمای خرید',
  title: 'آی‌دی پابجی را از کجا پیدا کنیم؟',
  meta: '۲۰ مهر، ۳ دقیقه مطالعه',
  image: 'Articles/article-game-id-wide.png',
  body,
  inlineImageBody,
  product: {
    gameSlug: 'pubg-mobile',
    icon: 'Icons/icon-coins.png',
    currency: 'یوسی',
    game: 'PUBG Mobile',
    fromPrice: 128470,
    priceNote: '(نمونه)',
    cta: 'خرید یوسی',
  },
  related: [
    { slug: 'royale-pass-vs-uc', image: 'Articles/article-topup-square.png', title: 'فرق رویال پس و یوسی', excerpt: 'کدام برای خرید ماهانه به‌صرفه‌تر است؟', date: '۱۸ مهر' },
    { slug: 'gift-card-region', image: 'Articles/article-giftcards-square.png', title: 'گیفت‌کارت مناسب منطقه اکانت', excerpt: 'منطقه کارت باید با منطقه اکانت یکی باشد.', date: '۱۲ مهر' },
  ],
}
