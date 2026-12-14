// Sample store catalog for the search (S-02) and the games directory (S-03). Not a design board: the
// designer reviews those screens with ?fixture=design. BIXY-02 replaces it with the catalog API.
export default {
  categories: [
    { slug: 'mobile-games', title: 'بازی موبایل' },
    { slug: 'pc-games', title: 'بازی کامپیوتر' },
    { slug: 'gift-cards', title: 'گیفت‌کارت' },
    { slug: 'game-currency', title: 'ارز بازی' },
  ],
  games: [
    { slug: 'pubg-mobile', name: 'PUBG Mobile', faName: 'پابجی موبایل', meta: 'یوسی', categories: ['mobile-games', 'game-currency'] },
    { slug: 'free-fire', name: 'Free Fire', faName: 'فری فایر', meta: 'الماس', categories: ['mobile-games', 'game-currency'] },
    { slug: 'call-of-duty-mobile', name: 'Call of Duty Mobile', faName: 'کالاف دیوتی موبایل', meta: 'سی‌پی', categories: ['mobile-games', 'game-currency'] },
    { slug: 'clash-royale', name: 'Clash Royale', faName: 'کلش رویال', meta: 'جواهر', categories: ['mobile-games', 'game-currency'] },
    { slug: 'brawl-stars', name: 'Brawl Stars', faName: 'براول استارز', meta: 'جواهر', categories: ['mobile-games', 'game-currency'] },
    { slug: 'steam', name: 'Steam', faName: 'استیم', meta: 'گیفت‌کارت', categories: ['gift-cards', 'pc-games'] },
  ],
}
