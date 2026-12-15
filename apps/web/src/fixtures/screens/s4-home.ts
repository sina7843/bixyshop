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
  hero: {
    eyebrow: 'شارژ بازی با قیمت روز',
    title: 'یوسی و الماس، با قیمت لحظه‌ای',
    description: 'بسته را انتخاب کنید، آی‌دی بازی را بدهید و سفارش هر اکانت را جدا دنبال کنید.',
    cta: 'خرید یوسی',
    gameSlug: 'pubg-mobile',
    dots: 3,
    active: 0,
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
