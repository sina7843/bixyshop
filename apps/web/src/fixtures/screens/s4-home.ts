// Sample data of the design boards stage4/Main.dc.html (mobile) and stage4/HomeDesktop.dc.html (desktop).
const offers = [
  { image: 'Articles/article-offer-square.png', chip: '۵٪ تخفیف (نمونه)', title: 'بسته 1800 یوسی PUBG Mobile', gameSlug: 'pubg-mobile' },
  { image: 'Articles/article-giftcards-square.png', chip: 'پیشنهاد هفته', title: 'گیفت‌کارت‌های Steam', gameSlug: 'steam' },
]

const features = [
  { image: 'Icons/icon-support.png', title: 'پشتیبانی واقعی' },
  { image: 'Icons/icon-wallet.png', title: 'کیف پول و درگاه' },
  { image: 'Icons/icon-verification.png', title: 'پیگیری هر ردیف' },
]

const withText = <T,>(rows: T[], texts: string[]) => rows.map((r, i) => ({ ...r, text: texts[i] }))

export default {
  heading: 'بیکسی‌شاپ، خرید ارز و گیفت‌کارت بازی',
  cartCount: 0,
  // F-IMG-02: the carousel = the banners marked «فعال» in the panel, in panel order (s5-admin-banners). Slide 1 is the
  // board's banner (copy unchanged, D22 eyebrow); `description` shows on desktop only.
  hero: {
    active: 0,
    slides: [
      { eyebrow: 'شارژ بازی با قیمت روز', title: 'یوسی و الماس، با قیمت لحظه‌ای', description: 'بسته را انتخاب کنید، آی‌دی بازی را بدهید و سفارش هر اکانت را جدا دنبال کنید.', cta: 'خرید یوسی', gameSlug: 'pubg-mobile', images: { desktop: 'Banners/hero-topup-desktop.png', desktopDark: 'Banners/hero-topup-desktop-dark.png', mobile: 'Banners/hero-topup-mobile-2x1.png', mobileDark: 'Banners/hero-topup-mobile-2x1-dark.png' } },
      { eyebrow: 'PUBG Mobile', title: 'یوسی پابجی موبایل', description: 'برای چند اکانت در یک سبد بخرید و هر سفارش را جدا دنبال کنید.', cta: 'خرید یوسی', gameSlug: 'pubg-mobile', images: { desktop: 'Banners/hero-pubg-mobile-desktop.png', desktopDark: 'Banners/hero-pubg-mobile-desktop-dark.png', mobile: 'Banners/hero-pubg-mobile-mobile-2x1.png', mobileDark: 'Banners/hero-pubg-mobile-mobile-2x1-dark.png' } },
      { eyebrow: 'Free Fire', title: 'الماس فری فایر', description: 'بسته را انتخاب کنید و آی‌دی بازی را وارد کنید.', cta: 'خرید الماس', gameSlug: 'free-fire', images: { desktop: 'Banners/hero-free-fire-desktop.png', desktopDark: 'Banners/hero-free-fire-desktop-dark.png', mobile: 'Banners/hero-free-fire-mobile-2x1.png', mobileDark: 'Banners/hero-free-fire-mobile-2x1-dark.png' } },
      { eyebrow: 'Call of Duty Mobile', title: 'سی‌پی کالاف دیوتی موبایل', description: 'قیمت هر بسته را قبل از پرداخت می‌بینید.', cta: 'خرید سی‌پی', gameSlug: 'call-of-duty-mobile', images: { desktop: 'Banners/hero-call-of-duty-mobile-desktop.png', desktopDark: 'Banners/hero-call-of-duty-mobile-desktop-dark.png', mobile: 'Banners/hero-call-of-duty-mobile-mobile-2x1.png', mobileDark: 'Banners/hero-call-of-duty-mobile-mobile-2x1-dark.png' } },
      { eyebrow: 'Clash Royale', title: 'جواهر کلش رویال', description: 'با کیف پول، درگاه یا هر دو پرداخت کنید.', cta: 'خرید جواهر', gameSlug: 'clash-royale', images: { desktop: 'Banners/hero-clash-royale-desktop.png', desktopDark: 'Banners/hero-clash-royale-desktop-dark.png', mobile: 'Banners/hero-clash-royale-mobile-2x1.png', mobileDark: 'Banners/hero-clash-royale-mobile-2x1-dark.png' } },
      { eyebrow: 'Brawl Stars', title: 'جواهر براول استارز', description: 'وضعیت سفارش هر اکانت را جدا ببینید.', cta: 'خرید جواهر', gameSlug: 'brawl-stars', images: { desktop: 'Banners/hero-brawl-stars-desktop.png', desktopDark: 'Banners/hero-brawl-stars-desktop-dark.png', mobile: 'Banners/hero-brawl-stars-mobile-2x1.png', mobileDark: 'Banners/hero-brawl-stars-mobile-2x1-dark.png' } },
      { eyebrow: 'Steam', title: 'گیفت‌کارت استیم', description: 'منطقه کارت را با منطقه اکانت یکی کنید.', cta: 'خرید گیفت‌کارت', gameSlug: 'steam', images: { desktop: 'Banners/hero-steam-desktop.png', desktopDark: 'Banners/hero-steam-desktop-dark.png', mobile: 'Banners/hero-steam-mobile-2x1.png', mobileDark: 'Banners/hero-steam-mobile-2x1-dark.png' } },
    ],
  },
  categories: [
    { slug: 'mobile-games', image: 'Icons/icon-mobile-games.png', title: 'بازی موبایل', meta: '۲۴ بازی' },
    { slug: 'pc-games', image: 'Icons/icon-pc-games.png', title: 'بازی کامپیوتر', meta: '۱۱ بازی' },
    { slug: 'gift-cards', image: 'Icons/icon-gift-card.png', title: 'گیفت‌کارت', meta: '۹ برند' },
    { slug: 'game-currency', image: 'Icons/icon-coins.png', title: 'ارز بازی', meta: '۱۸ بازی' },
  ],
  games: [
    // F-IMG-01: sample art only (publisher store icons, dev/staging); real data brings its own image (BIXY-02).
    { slug: 'pubg-mobile', name: 'PUBG Mobile', meta: 'یوسی', cover: 'Games/pubg-mobile-store-icon.png' },
    { slug: 'free-fire', name: 'Free Fire', meta: 'الماس', cover: 'Games/free-fire-store-icon.png' },
    { slug: 'call-of-duty-mobile', name: 'Call of Duty Mobile', meta: 'سی‌پی', cover: 'Games/call-of-duty-mobile-store-icon.png' },
    { slug: 'clash-royale', name: 'Clash Royale', meta: 'جواهر', cover: 'Games/clash-royale-store-icon.png' },
    { slug: 'brawl-stars', name: 'Brawl Stars', meta: 'جواهر', cover: 'Games/brawl-stars-store-icon.png' },
    { slug: 'steam', name: 'Steam', meta: 'گیفت‌کارت', cover: 'Games/steam-store-icon.png' },
  ],
  mobile: {
    allGames: 'همه',
    offers: withText(offers, ['', 'منطقه کارت را با منطقه اکانت یکی کنید.']),
    features: withText(features, ['', '', '']),
    articles: [
      { slug: 'royal-pass-vs-uc', image: 'Articles/article-topup-square.png', title: 'فرق رویال پس و یوسی', excerpt: 'کدام برای خرید ماهانه به‌صرفه‌تر است؟', date: '۱۸ مهر', readTime: '' },
      { slug: 'gift-card-region', image: 'Articles/article-giftcards-square.png', title: 'گیفت‌کارت مناسب منطقه اکانت', excerpt: 'منطقه کارت باید با منطقه اکانت یکی باشد.', date: '۱۲ مهر', readTime: '' },
    ],
  },
  desktop: {
    allGames: 'همه بازی‌ها',
    offers: withText(offers, ['تا پایان هفته، فقط برای همین بسته.', 'منطقه کارت را با منطقه اکانت یکی کنید.']),
    features: withText(features, ['چت آنلاین و تیکت، همراه شماره سفارش', 'پرداخت از کیف پول، درگاه یا هر دو', 'وضعیت هر بسته و اکانت جدا']),
    articles: [
      { slug: 'find-pubg-id', image: 'Articles/article-game-id-wide.png', title: 'آی‌دی پابجی را از کجا پیدا کنیم؟', excerpt: 'آی‌دی عددی بازی را از پروفایل داخل بازی کپی کنید؛ نام کاربری کافی نیست.', date: '۲۰ مهر', readTime: '۳ دقیقه' },
      { slug: 'royal-pass-vs-uc', image: 'Articles/article-topup-wide.png', title: 'فرق رویال پس و یوسی', excerpt: 'کدام برای خرید ماهانه به‌صرفه‌تر است؟', date: '۱۸ مهر', readTime: '۴ دقیقه' },
      { slug: 'gift-card-region', image: 'Articles/article-giftcards-wide.png', title: 'گیفت‌کارت مناسب منطقه اکانت', excerpt: 'منطقه کارت باید با منطقه اکانت یکی باشد.', date: '۱۲ مهر', readTime: '۲ دقیقه' },
    ],
  },
}
