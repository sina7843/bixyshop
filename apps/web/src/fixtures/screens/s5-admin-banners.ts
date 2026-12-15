// Sample data of pages/source/stage5/BannersMobile.dc.html and BannersDesktop.dc.html (same data on both boards).
export default {
  banners: [
    { title: 'شارژ بازی با قیمت روز', state: 'فعال', tone: 'ok', selected: true, light: 'Banners/hero-topup-desktop.png', dark: 'Banners/hero-topup-desktop-dark.png', meta: 'مقصد: PUBG Mobile، از ۱ آبان، بدون پایان' },
    { title: 'گیفت‌کارت‌ها', state: 'زمان‌بندی‌شده', tone: 'info', selected: false, light: 'Banners/hero-giftcards-desktop.png', dark: 'Banners/hero-giftcards-desktop-dark.png', meta: 'مقصد: گیفت‌کارت‌ها، از ۵ آبان تا ۲۰ آبان' },
    { title: 'پیشنهاد ویژه', state: 'پیش‌نویس', tone: 'neutral', selected: false, light: 'Banners/hero-offer-desktop.png', dark: 'Banners/hero-offer-desktop-dark.png', meta: 'مقصد: تعیین نشده' },
  ],
  targets: [
    { value: 'pubg', label: 'صفحه PUBG Mobile' },
    { value: 'ff', label: 'صفحه Free Fire' },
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
