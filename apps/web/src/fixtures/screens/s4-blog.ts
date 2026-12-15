// Sample data of pages/source/stage4/BlogMobile.dc.html and BlogDesktop.dc.html.
// `slug` is not in the design source: it only gives each card a link target until the articles API exists.
export default {
  title: 'بلاگ بیکسی‌شاپ',
  lead: 'راهنمای خرید، احراز و پرداخت، و ترفندهای بازی.',
  cats: ['همه', 'راهنمای خرید', 'احراز و پرداخت', 'ترفند بازی'],
  activeCat: 0,
  page: 1,
  pages: 6,
  cartCount: 0,
  mobile: {
    // the first article is the large card, the rest are rows
    articles: [
      { slug: 'pubg-id', image: 'Articles/article-game-id-wide.png', title: 'آی‌دی پابجی را از کجا پیدا کنیم؟', excerpt: 'آی‌دی عددی بازی را از پروفایل داخل بازی کپی کنید؛ نام کاربری کافی نیست.', date: '۲۰ مهر', readTime: '۳ دقیقه' },
      { slug: 'royal-pass-uc', image: 'Articles/article-topup-square.png', title: 'فرق رویال پس و یوسی', excerpt: 'کدام برای خرید ماهانه به‌صرفه‌تر است؟', date: '۱۸ مهر' },
      { slug: 'giftcard-region', image: 'Articles/article-giftcards-square.png', title: 'گیفت‌کارت مناسب منطقه اکانت', excerpt: 'منطقه کارت باید با منطقه اکانت یکی باشد.', date: '۱۲ مهر' },
      { slug: 'why-verification', image: 'Articles/article-verification-square.png', title: 'چرا برای بعضی خریدها احراز لازم است؟', excerpt: 'سقف یک خرید و سقف مجموع حساب به زبان ساده.', date: '۸ مهر' },
      { slug: 'mixed-payment', image: 'Articles/article-payment-square.png', title: 'پرداخت ترکیبی با کیف پول و درگاه', excerpt: 'چطور بخشی از مبلغ را از کیف پول بدهید.', date: '۲ مهر' },
    ],
  },
  desktop: {
    articles: [
      { slug: 'pubg-id', image: 'Articles/article-game-id-wide.png', title: 'آی‌دی پابجی را از کجا پیدا کنیم؟', excerpt: 'آی‌دی عددی بازی را از پروفایل داخل بازی کپی کنید؛ نام کاربری کافی نیست.', date: '۲۰ مهر', readTime: '۳ دقیقه' },
      { slug: 'royal-pass-uc', image: 'Articles/article-topup-wide.png', title: 'فرق رویال پس و یوسی', excerpt: 'کدام برای خرید ماهانه به‌صرفه‌تر است؟', date: '۱۸ مهر', readTime: '۴ دقیقه' },
      { slug: 'giftcard-region', image: 'Articles/article-giftcards-wide.png', title: 'گیفت‌کارت مناسب منطقه اکانت', excerpt: 'منطقه کارت باید با منطقه اکانت یکی باشد.', date: '۱۲ مهر', readTime: '۲ دقیقه' },
      { slug: 'why-verification', image: 'Articles/article-verification-wide.png', title: 'چرا برای بعضی خریدها احراز لازم است؟', excerpt: 'سقف یک خرید و سقف مجموع حساب به زبان ساده.', date: '۸ مهر', readTime: '۳ دقیقه' },
      { slug: 'mixed-payment', image: 'Articles/article-payment-wide.png', title: 'پرداخت ترکیبی با کیف پول و درگاه', excerpt: 'چطور بخشی از مبلغ را از کیف پول بدهید.', date: '۲ مهر', readTime: '۲ دقیقه' },
      { slug: 'multi-account-cart', image: 'Articles/article-cart-wide.png', title: 'خرید برای چند اکانت در یک سبد', excerpt: 'هر بسته برای هر اکانت یک ردیف جداست.', date: '۲۸ شهریور', readTime: '۳ دقیقه' },
    ],
  },
}
