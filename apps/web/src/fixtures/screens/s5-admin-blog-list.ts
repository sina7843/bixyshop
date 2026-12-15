// F-UI-11 (D17): staging sample of the admin article list (no design board yet; DESIGN REVIEW NEEDED).
// Titles and categories follow s4-blog and s5-admin-blog-editor; every row opens the sample editor.
export default {
  articles: [
    { slug: 'find-pubg-id', title: 'آی‌دی پابجی را از کجا پیدا کنیم؟', category: 'راهنمای خرید', status: 'draft', date: 'ذخیره ۲ دقیقه پیش' },
    { slug: 'season-pass-guide', title: 'راهنمای رویال پس فصل تازه', category: 'ترفند بازی', status: 'scheduled', date: '۵ آبان، ۱۰:۰۰' },
    { slug: 'royal-pass-uc', title: 'فرق رویال پس و یوسی', category: 'راهنمای خرید', status: 'published', date: '۱۸ مهر' },
    { slug: 'giftcard-region', title: 'گیفت‌کارت مناسب منطقه اکانت', category: 'راهنمای خرید', status: 'published', date: '۱۲ مهر' },
    { slug: 'why-verification', title: 'چرا برای بعضی خریدها احراز لازم است؟', category: 'احراز و پرداخت', status: 'published', date: '۸ مهر' },
    { slug: 'mixed-payment', title: 'پرداخت ترکیبی با کیف پول و درگاه', category: 'احراز و پرداخت', status: 'published', date: '۲ مهر' },
  ] as { slug: string; title: string; category: string; status: 'draft' | 'scheduled' | 'published'; date: string }[],
}
