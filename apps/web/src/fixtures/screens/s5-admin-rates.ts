// Sample data of the boards stage5/RatesMobile.dc.html and stage5/RatesDesktop.dc.html (same data on both).
export default {
  sources: [
    { name: 'نرخ دلار', value: '۸۸٬۴۰۰', unit: 'تومان', state: '۱۲ دقیقه پیش', tone: 'warn', icon: 'clock', manual: false, manualNote: 'خاموش: از سرویس نرخ' },
    { name: 'یوسی (هر واحد)', value: '۱٬۱۷۵', unit: 'تومان', state: 'به‌روز', tone: 'ok', icon: 'check-circle', manual: false, manualNote: 'خاموش: از نرخ دلار' },
    { name: 'الماس Free Fire', value: '۷۲۰', unit: 'تومان', state: 'دستی', tone: 'info', icon: 'edit', manual: true, manualNote: 'روشن: مریم، دیروز' },
  ],
  groups: [
    { name: 'پایه', note: 'بیشتر بسته‌ها', kind: 'درصد', value: '۸٪', count: '۱۴ بسته', on: true },
    { name: 'عمده', note: 'بسته‌های بزرگ', kind: 'درصد', value: '۵٪', count: '۶ بسته', on: true },
    { name: 'گیفت‌کارت', note: '', kind: 'مبلغ ثابت', value: '۹۰٬۰۰۰ تومان', count: '۷ بسته', on: true },
  ],
  order: 'group',
  orders: [
    { value: 'group', label: 'اول سود گروه، بعد تخفیف' },
    { value: 'discount', label: 'اول تخفیف، بعد سود گروه' },
  ],
  pack: '325',
  packs: [
    { value: '325', label: '325 یوسی، PUBG Mobile' },
    { value: '660', label: '660 یوسی، PUBG Mobile' },
  ],
  calc: [
    { label: 'مقدار × نرخ گروه', value: '۳۲۵ × ۱٬۱۷۵ = ۳۸۱٬۸۷۵' },
    { label: 'سود گروه پایه (۸٪)', value: '۳۰٬۵۵۰' },
  ],
  salePrice: 412425,
  log: [
    { icon: 'edit', text: 'نرخ الماس Free Fire دستی شد: ۷۲۰ تومان', meta: 'مریم، دیروز ۱۴:۲۰' },
    { icon: 'percent', text: 'سود گروه عمده از ۶٪ به ۵٪', meta: 'مریم، ۳ روز پیش' },
    { icon: 'alert', text: 'سرویس نرخ ۲۰ دقیقه پاسخ نداد؛ فروش بسته‌های وابسته به نرخ متوقف شد.', meta: 'سیستم، ۴ روز پیش' },
  ],
} as const
