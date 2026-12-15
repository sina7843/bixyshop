// F-UI-12 (b) (D16, V-06): staging sample of the game page content form (no design board yet; DESIGN REVIEW NEEDED).
// The texts are the game board's (s2-game), so what is edited here is what /games/pubg-mobile shows.
import game from './s2-game'
import home from './s4-home'

export default {
  games: home.games.map((g) => ({ value: g.slug, label: g.name })),
  name: game.game.name,
  about: game.game.about,
  guide: game.guide.map((s) => s.title),
  faq: game.desktop.faq.map((f) => ({ ...f })),
  slug: 'pubg-mobile',
  slugPrefix: 'bixyshop.ir/games/',
  seoPath: 'bixyshop.ir › games › ',
  seoTitle: 'خرید یوسی PUBG Mobile با قیمت روز | بیکسی‌شاپ',
  metaDescription: 'یوسی پابجی موبایل را با آی‌دی بازی بخرید و وضعیت هر اکانت را جدا دنبال کنید. قیمت هر بسته را پیش از پرداخت می‌بینید.',
  seo: game.seo,
  tools: [
    { icon: 'file', label: 'تیتر' },
    { icon: 'menu', label: 'فهرست' },
    { icon: 'external', label: 'پیوند' },
    { icon: 'image', label: 'تصویر' },
    { icon: 'info', label: 'نکته' },
  ],
}
