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
  packs: [
    { name: '60 یوسی', mode: 'از نرخ', group: 'پایه', price: '89000', tag: '', on: true },
    { name: '325 یوسی', mode: 'از نرخ', group: 'پایه', price: '412425', tag: 'پرفروش', on: true },
    { name: '660 یوسی', mode: 'از نرخ', group: 'پایه', price: '815000', tag: '', on: true },
    { name: '1800 یوسی', mode: 'از نرخ', group: 'عمده', price: '2010000', tag: '', on: true },
    { name: '3850 یوسی', mode: 'ثابت', group: 'عمده', price: '4190000', tag: '', on: false },
    { name: 'Royale Pass', mode: 'ثابت', group: 'پایه', price: '498000', tag: 'جدید', on: true },
  ],
  fields: [
    { label: 'آی‌دی بازیکن', meta: 'عدد، اجباری، ۸ تا ۱۲ رقم' },
    { label: 'نام کاربری در بازی', meta: 'متن، اختیاری، برای کنترل همکار' },
    { label: 'روش تحویل', meta: 'انتخابی: با آی‌دی' },
  ],
}
