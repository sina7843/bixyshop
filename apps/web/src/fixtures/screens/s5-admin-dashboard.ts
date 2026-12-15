// Sample data of the boards stage5/DashMobile.dc.html (mobile) and stage5/Main.dc.html (desktop).
const tasks = [
  { icon: 'shield', label: 'احراز منتظر بررسی', count: '۳', to: '/admin/verification' },
  { icon: 'chat', label: 'تیکت بی‌پاسخ', count: '۴', to: '/admin/tickets' },
  { icon: 'alert', label: 'ردیف نیازمند پیگیری', count: '۱', to: '/admin/orders' },
  { icon: 'refresh', label: 'برگشت وجه منتظر تأیید', count: '۲', to: '/admin/wallet' },
]

const recent = [
  { id: '1046', ago: '۲ دقیقه پیش', phone: '0935 ••• 4410', items: '660 یوسی × ۱ اکانت', total: 984000, payment: 'confirmed', ful: 'queue' },
  { id: '1045', ago: '۵ دقیقه پیش', phone: '0912 ••• 6789', items: '520 الماس Free Fire', total: 412300, payment: 'pending', ful: 'queue' },
  { id: '1044', ago: '۸ دقیقه پیش', phone: '0901 ••• 2290', items: '660 یوسی × ۲ اکانت', total: 1968000, payment: 'confirmed', ful: 'partial' },
  { id: '1043', ago: '۹ دقیقه پیش', phone: '0919 ••• 0071', items: '520 الماس Free Fire', total: 412300, payment: 'confirmed', ful: 'progress' },
  { id: '1042', ago: '۱۴ دقیقه پیش', phone: '0912 ••• 6789', items: '325 یوسی × ۲، 520 الماس', total: 1652880, payment: 'confirmed', ful: 'partial' },
  { id: '1039', ago: '۴۰ دقیقه پیش', phone: '0938 ••• 5512', items: '880 سی‌پی × ۳ اکانت', total: 2704000, payment: 'confirmed', ful: 'followup' },
] as const

export default {
  range: 'today',
  ranges: [
    { value: 'today', label: 'امروز' },
    { value: 'week', label: '۷ روز' },
    { value: 'month', label: '۳۰ روز' },
  ],
  noticeTitle: 'سرویس نرخ ۱۲ دقیقه است به‌روز نشده',
  tasks,
  chartUnit: 'میلیون تومان',
  days: [
    { l: 'چ', v: '۳۱', h: '62%', today: false },
    { l: 'پ', v: '۴۰', h: '80%', today: false },
    { l: 'ج', v: '۴۶', h: '92%', today: false },
    { l: 'ش', v: '۳۵', h: '70%', today: false },
    { l: 'ی', v: '۲۸', h: '56%', today: false },
    { l: 'د', v: '۳۹', h: '78%', today: false },
    { l: 'امروز', v: '۴۹', h: '98%', today: true },
  ],
  mobile: {
    subtitle: 'سه‌شنبه ۲۸ مهر، ارقام نمونه',
    noticeText: 'سرویس نرخ پاسخ نمی‌دهد؛ فروش بسته‌های وابسته به نرخ تا برگشت نرخ متوقف است.',
    stats: [
      { icon: 'dollar', tone: 'brand', label: 'فروش امروز (تومان)', value: '۴۸٫۶ میلیون', hint: '۶۲ سفارش' },
      { icon: 'layers', tone: 'brand', label: 'ردیف در صف', value: '۹', hint: '۷ بدون مسئول' },
      { icon: 'shield', tone: 'warn', label: 'احراز منتظر', value: '۳', hint: 'قدیمی‌ترین ۴۰ دقیقه' },
      { icon: 'chat', tone: 'warn', label: 'تیکت بی‌پاسخ', value: '۴', hint: 'قدیمی‌ترین ۲۵ دقیقه' },
    ],
    recent: [recent[0], recent[1], recent[2], recent[5]],
  },
  desktop: {
    subtitle: 'سه‌شنبه ۲۸ مهر. همه ارقام نمونه‌اند.',
    noticeText: 'سرویس نرخ پاسخ نمی‌دهد؛ فروش بسته‌های وابسته به نرخ تا برگشت نرخ متوقف است.',
    stats: [
      { icon: 'dollar', tone: 'brand', label: 'فروش امروز (تومان)', value: '۴۸٬۶۰۰٬۰۰۰', hint: '۶۲ سفارش' },
      { icon: 'layers', tone: 'brand', label: 'ردیف در صف', value: '۹', hint: '۷ ردیف بدون مسئول' },
      { icon: 'shield', tone: 'warn', label: 'احراز منتظر بررسی', value: '۳', hint: 'قدیمی‌ترین: ۴۰ دقیقه' },
      { icon: 'chat', tone: 'warn', label: 'تیکت بی‌پاسخ', value: '۴', hint: 'قدیمی‌ترین: ۲۵ دقیقه' },
    ],
    recent: [...recent],
  },
}
