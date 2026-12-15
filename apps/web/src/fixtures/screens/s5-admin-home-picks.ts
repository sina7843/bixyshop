// F-UI-12 (a) (D16): staging sample of the home picks form (no design board yet; DESIGN REVIEW NEEDED).
// Games and offers are the home board's (s4-home): the manual order below is the order the home page shows.
import home from './s4-home'

export default {
  bestsellerMode: 'manual' as 'auto' | 'manual',
  games: home.games.map((g) => ({ slug: g.slug, name: g.name })),
  bestsellers: home.games.map((g) => g.slug),
  // Scenario 8: «پیشنهاد ویژه» is always picked by hand.
  offers: [
    { id: 'pubg-1800', title: 'بسته 1800 یوسی PUBG Mobile' },
    { id: 'steam-cards', title: 'گیفت‌کارت‌های Steam' },
  ],
  offerOptions: [
    { id: 'pubg-1800', title: 'بسته 1800 یوسی PUBG Mobile' },
    { id: 'steam-cards', title: 'گیفت‌کارت‌های Steam' },
    { id: 'ff-520', title: 'بسته 520 الماس Free Fire' },
    { id: 'codm-880', title: 'بسته 880 سی‌پی Call of Duty Mobile' },
  ],
}
