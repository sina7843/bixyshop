// Sample data of pages/source/stage5/BannersMobile.dc.html and BannersDesktop.dc.html (same data on both boards).
export default {
  banners: [
    { title: 'شارژ بازی با قیمت روز', state: 'فعال', tone: 'ok', selected: true, light: 'Banners/hero-topup-desktop.png', dark: 'Banners/hero-topup-desktop-dark.png', meta: 'مقصد: PUBG Mobile، از ۱ آبان، بدون پایان' },
    // F-IMG-02: the home carousel shows the «فعال» rows in this order; Google Play stays a draft until it is on the store.
    { title: 'یوسی پابجی موبایل', state: 'فعال', tone: 'ok', selected: false, light: 'Banners/hero-pubg-mobile-desktop.png', dark: 'Banners/hero-pubg-mobile-desktop-dark.png', meta: 'مقصد: PUBG Mobile، از ۱ آبان، بدون پایان' },
    { title: 'الماس فری فایر', state: 'فعال', tone: 'ok', selected: false, light: 'Banners/hero-free-fire-desktop.png', dark: 'Banners/hero-free-fire-desktop-dark.png', meta: 'مقصد: Free Fire، از ۱ آبان، بدون پایان' },
    { title: 'سی‌پی کالاف دیوتی موبایل', state: 'فعال', tone: 'ok', selected: false, light: 'Banners/hero-call-of-duty-mobile-desktop.png', dark: 'Banners/hero-call-of-duty-mobile-desktop-dark.png', meta: 'مقصد: Call of Duty Mobile، از ۱ آبان، بدون پایان' },
    { title: 'جواهر کلش رویال', state: 'فعال', tone: 'ok', selected: false, light: 'Banners/hero-clash-royale-desktop.png', dark: 'Banners/hero-clash-royale-desktop-dark.png', meta: 'مقصد: Clash Royale، از ۱ آبان، بدون پایان' },
    { title: 'جواهر براول استارز', state: 'فعال', tone: 'ok', selected: false, light: 'Banners/hero-brawl-stars-desktop.png', dark: 'Banners/hero-brawl-stars-desktop-dark.png', meta: 'مقصد: Brawl Stars، از ۱ آبان، بدون پایان' },
    { title: 'گیفت‌کارت استیم', state: 'فعال', tone: 'ok', selected: false, light: 'Banners/hero-steam-desktop.png', dark: 'Banners/hero-steam-desktop-dark.png', meta: 'مقصد: Steam، از ۱ آبان، بدون پایان' },
    { title: 'گیفت‌کارت گوگل پلی', state: 'پیش‌نویس', tone: 'neutral', selected: false, light: 'Banners/hero-google-play-desktop.png', dark: 'Banners/hero-google-play-desktop-dark.png', meta: 'مقصد: Google Play، زمان‌بندی نشده' },
    { title: 'گیفت‌کارت‌ها', state: 'زمان‌بندی‌شده', tone: 'info', selected: false, light: 'Banners/hero-giftcards-desktop.png', dark: 'Banners/hero-giftcards-desktop-dark.png', meta: 'مقصد: گیفت‌کارت‌ها، از ۵ آبان تا ۲۰ آبان' },
    { title: 'پیشنهاد ویژه', state: 'پیش‌نویس', tone: 'neutral', selected: false, light: 'Banners/hero-offer-desktop.png', dark: 'Banners/hero-offer-desktop-dark.png', meta: 'مقصد: تعیین نشده' },
  ],
  targets: [
    { value: 'pubg', label: 'صفحه PUBG Mobile' },
    { value: 'ff', label: 'صفحه Free Fire' },
    { value: 'codm', label: 'صفحه Call of Duty Mobile' },
    { value: 'clash', label: 'صفحه Clash Royale' },
    { value: 'brawl', label: 'صفحه Brawl Stars' },
    { value: 'steam', label: 'صفحه Steam' },
    { value: 'gplay', label: 'صفحه Google Play' },
    { value: 'gift', label: 'گیفت‌کارت‌ها' },
    { value: 'url', label: 'آدرس دلخواه' },
  ],
  slots: [
    { name: 'دسکتاپ، روشن', size: '۱۹۲۰×۶۴۰', check: 'کنتراست مناسب', tone: 'ok' },
    { name: 'دسکتاپ، تیره', size: '۱۹۲۰×۶۴۰', check: 'کنتراست مناسب', tone: 'ok' },
    { name: 'موبایل، روشن', size: '۱۲۰۰×۶۰۰', check: 'کنتراست مناسب', tone: 'ok' },
    { name: 'موبایل، تیره', size: '۱۲۰۰×۶۰۰', check: 'کنتراست مناسب', tone: 'ok' },
  ],
  form: {
    active: true,
    eyebrow: 'شارژ بازی با قیمت روز',
    title: 'یوسی و الماس، با قیمت لحظه‌ای',
    button: 'خرید یوسی',
    target: 'pubg',
    start: '۱ آبان ۱۴۰۵',
    end: '',
  },
} as const
