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
    // F-IMG-01: `cover` = the publisher's store icon (sample art, dev/staging only; BIXY-02 serves each game's image).
    { slug: 'pubg-mobile', name: 'PUBG Mobile', faName: 'پابجی موبایل', meta: 'یوسی', categories: ['mobile-games', 'game-currency'], cover: 'Games/pubg-mobile-store-icon.png' },
    { slug: 'free-fire', name: 'Free Fire', faName: 'فری فایر', meta: 'الماس', categories: ['mobile-games', 'game-currency'], cover: 'Games/free-fire-store-icon.png' },
    { slug: 'call-of-duty-mobile', name: 'Call of Duty Mobile', faName: 'کالاف دیوتی موبایل', meta: 'سی‌پی', categories: ['mobile-games', 'game-currency'], cover: 'Games/call-of-duty-mobile-store-icon.png' },
    { slug: 'clash-royale', name: 'Clash Royale', faName: 'کلش رویال', meta: 'جواهر', categories: ['mobile-games', 'game-currency'], cover: 'Games/clash-royale-store-icon.png' },
    { slug: 'brawl-stars', name: 'Brawl Stars', faName: 'براول استارز', meta: 'جواهر', categories: ['mobile-games', 'game-currency'], cover: 'Games/brawl-stars-store-icon.png' },
    { slug: 'steam', name: 'Steam', faName: 'استیم', meta: 'گیفت‌کارت', categories: ['gift-cards', 'pc-games'], cover: 'Games/steam-store-icon.png' },
    { slug: 'pubg-mobile-lite', name: 'PUBG Mobile Lite', faName: 'پابجی موبایل لایت', meta: 'بی‌سی', categories: ['mobile-games', 'game-currency'], cover: 'Games/pubg-mobile-lite-store-icon.png' },
    { slug: 'pubg-new-state', name: 'PUBG: New State', faName: 'پابجی نیو استیت', meta: 'ان‌سی', categories: ['mobile-games', 'game-currency'], cover: 'Games/pubg-new-state-store-icon.png' },
    { slug: 'google-play', name: 'Google Play', faName: 'گوگل پلی', meta: 'گیفت‌کارت', categories: ['gift-cards'], cover: 'Games/google-play-store-icon.png' },
    { slug: 'playstation', name: 'PlayStation', faName: 'پلی‌استیشن', meta: 'گیفت‌کارت', categories: ['gift-cards'], cover: 'Games/playstation-store-icon.png' },
    { slug: 'xbox', name: 'Xbox', faName: 'ایکس‌باکس', meta: 'گیفت‌کارت', categories: ['gift-cards'], cover: 'Games/xbox-store-icon.png' },
    { slug: 'apple', name: 'Apple', faName: 'اپل', meta: 'گیفت‌کارت', categories: ['gift-cards'], cover: 'Games/apple-store-icon.png' },
  ],
}
