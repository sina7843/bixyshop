// Sample data of the boards stage5/RatesMobile.dc.html and stage5/RatesDesktop.dc.html (same data on both).
// V-01 (client voice): named dollars, each with a toman value; profit is set per package (Products page).
export default {
  dollars: [
    { name: 'دلار عمومی', value: '۹۰٬۰۰۰', unit: 'تومان', state: '۱۲ دقیقه پیش', tone: 'warn', icon: 'clock', manual: false, linked: '۱۸' },
    { name: 'دلار پابجی', value: '۸۱٬۰۰۰', unit: 'تومان', state: 'امروز ۹:۱۰، مریم', tone: 'ok', icon: 'check', manual: true, linked: '۱۰' },
    // A manual dollar not changed since midnight: warned in text and icon, never stops sales.
    { name: 'دلار فری فایر', value: '۸۴٬۵۰۰', unit: 'تومان', state: 'امروز به‌روز نشده', tone: 'warn', icon: 'alert', manual: true, linked: '۶' },
  ],
  order: 'profit',
  orders: [
    { value: 'profit', label: 'اول سود بسته، بعد تخفیف' },
    { value: 'discount', label: 'اول تخفیف، بعد سود بسته' },
  ],
  pack: '325',
  packs: [
    { value: '325', label: '325 یوسی، PUBG Mobile' },
    { value: '1800', label: '1800 یوسی، PUBG Mobile' },
  ],
  // Preview rows per package, as the server will return them (no money maths in the browser).
  preview: {
    '325': {
      calc: [
        { label: 'قیمت دلاری', value: '$4.99', ltr: true },
        { label: '× دلار پابجی (۸۱٬۰۰۰)', value: '۴۰۴٬۱۹۰' },
        { label: 'سود بسته (۱۰٪)', value: '۴۰٬۴۱۹' },
      ],
      salePrice: 444609,
    },
    '1800': {
      calc: [
        { label: 'قیمت دلاری', value: '$24.99', ltr: true },
        { label: '× دلار پابجی (۸۱٬۰۰۰)', value: '۲٬۰۲۴٬۱۹۰' },
        { label: 'سود ثابت بسته', value: '۶۰٬۰۰۰' },
      ],
      salePrice: 2084190,
    },
  },
  log: [
    { icon: 'edit', text: 'دلار پابجی از ۸۰٬۰۰۰ به ۸۱٬۰۰۰ تومان رسید؛ قیمت ۱۰ بسته عوض شد', meta: 'مریم، امروز ۹:۱۰' },
    { icon: 'plus', text: 'دلار تازه ساخته شد: دلار فری فایر', meta: 'مریم، ۳ روز پیش' },
    { icon: 'alert', text: 'سرویس نرخ ۲۰ دقیقه پاسخ نداد؛ فروش بسته‌های وابسته به نرخ متوقف شد.', meta: 'سیستم، ۴ روز پیش' },
  ],
} as const
