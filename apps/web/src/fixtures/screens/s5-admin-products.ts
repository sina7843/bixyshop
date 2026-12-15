// s5-admin-products: sample data of pages/source/stage5/ProductsMobile.dc.html + ProductsDesktop.dc.html.
export default {
  selected: 'pubg',
  game: {
    name: 'PUBG Mobile',
    metaMobile: 'یوسی، ۶ بسته، آخرین تغییر: مریم، دیروز',
    metaDesktop: 'خدمت: یوسی، ۶ بسته، آخرین تغییر: مریم، دیروز',
    visible: true,
  },
  // Mobile game picker.
  gameOptions: [
    { value: 'pubg', label: 'PUBG Mobile' },
    { value: 'ff', label: 'Free Fire' },
    { value: 'codm', label: 'Call of Duty Mobile' },
    { value: 'steam', label: 'Steam' },
  ],
  // Desktop game list.
  games: [
    { id: 'pubg', icon: 'mobile', name: 'PUBG Mobile', meta: 'یوسی، ۶ بسته', state: 'فعال', tone: 'ok' },
    { id: 'ff', icon: 'mobile', name: 'Free Fire', meta: 'الماس، ۵ بسته', state: 'فعال', tone: 'ok' },
    { id: 'codm', icon: 'mobile', name: 'Call of Duty Mobile', meta: 'سی‌پی، ۴ بسته', state: 'فعال', tone: 'ok' },
    { id: 'steam', icon: 'computer', name: 'Steam', meta: 'گیفت‌کارت، ۴ بسته', state: 'فعال', tone: 'ok' },
    { id: 'gplay', icon: 'gift', name: 'Google Play', meta: 'گیفت‌کارت، ۳ بسته', state: 'پیش‌نویس', tone: 'neutral' },
    { id: 'clash', icon: 'mobile', name: 'Clash Royale', meta: 'جم، ۰ بسته', state: 'پنهان', tone: 'neutral' },
  ] as { id: string; icon: string; name: string; meta: string; state: string; tone: 'ok' | 'neutral' }[],
  // V-01: sale price = USD price × dollar × (1 + percent/100) + fixed profit, whole toman (دلار پابجی = ۸۱٬۰۰۰).
  // «ثابت» packages have a manual toman price, no dollar and no profit. A package with both profits reads «۸٪ + ۵٬۰۰۰ تومان».
  packs: [
    { name: '60 یوسی', mode: 'از دلار', usd: '$0.99', dollar: 'دلار پابجی', profit: '۱۰٪', price: '88209', tag: '', on: true, image: 'Currency/currency-uc-1.png' },
    { name: '325 یوسی', mode: 'از دلار', usd: '$4.99', dollar: 'دلار پابجی', profit: '۱۰٪', price: '444609', tag: 'پرفروش', on: true, image: 'Currency/currency-uc-2.png' },
    { name: '660 یوسی', mode: 'از دلار', usd: '$9.99', dollar: 'دلار پابجی', profit: '۱۰٪', price: '890109', tag: '', on: true, image: 'Currency/currency-uc-3.png' },
    { name: '1800 یوسی', mode: 'از دلار', usd: '$24.99', dollar: 'دلار پابجی', profit: '۶۰٬۰۰۰ تومان', price: '2084190', tag: '', on: true, image: 'Currency/currency-uc-4.png' },
    { name: '3850 یوسی', mode: 'ثابت', usd: '', dollar: '', profit: '', price: '4190000', tag: '', on: false, image: 'Currency/currency-uc-4.png' },
    { name: 'Royale Pass', mode: 'ثابت', usd: '', dollar: '', profit: '', price: '498000', tag: 'جدید', on: true, image: 'Currency/pass-premium.png' },
  ],
  // F-UI-08 forms: «دسته» of a new game or service; the named dollars (s5-admin-rates) of the package form.
  categories: ['بازی موبایل', 'بازی کامپیوتر', 'گیفت‌کارت', 'ارز بازی'],
  dollars: [
    { name: 'دلار عمومی', rate: 90000 },
    { name: 'دلار پابجی', rate: 81000 },
    { name: 'دلار فری فایر', rate: 84500 },
  ],
  fields: [
    { label: 'آی‌دی بازیکن', meta: 'عدد، اجباری، ۸ تا ۱۲ رقم' },
    { label: 'نام کاربری در بازی', meta: 'متن، اختیاری، برای کنترل همکار' },
    { label: 'روش تحویل', meta: 'انتخابی: با آی‌دی' },
    // V-04 (client voice): field types «متن», «عدد», «رمز», «انتخابی»; each with «اجباری», help and «برای بسته‌های».
    { label: 'رمز اکانت', meta: 'رمز، اجباری، فقط بسته‌های «ورود به اکانت»' },
  ],
}
