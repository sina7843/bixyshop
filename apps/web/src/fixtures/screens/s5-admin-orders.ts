// Sample data of pages/source/stage5/OrdersMobile.dc.html and OrdersDesktop.dc.html.
const rows = [
  { id: '1046', date: '۱۸:۵۸', phone: '0935 ••• 4410', ver: 'none', items: '660 یوسی', total: 984000, payment: 'confirmed', ful: 'queue', rows: '۰ از ۱ انجام شد', owner: 'بدون مسئول', sel: true },
  { id: '1045', date: '۱۸:۵۵', phone: '0912 ••• 6789', ver: 'l1', items: '520 الماس Free Fire', total: 412300, payment: 'pending', ful: 'queue', rows: 'منتظر پرداخت', owner: '—', sel: false },
  { id: '1044', date: '۱۸:۵۲', phone: '0901 ••• 2290', ver: 'l1', items: '660 یوسی × ۲ اکانت', total: 1968000, payment: 'confirmed', ful: 'partial', rows: '۱ از ۲ انجام شد', owner: 'رضا', sel: true },
  { id: '1043', date: '۱۸:۵۱', phone: '0919 ••• 0071', ver: 'none', items: '520 الماس Free Fire', total: 412300, payment: 'confirmed', ful: 'progress', rows: '۰ از ۱ انجام شد', owner: 'سارا', sel: false },
  { id: '1042', date: '۱۸:۴۰', phone: '0912 ••• 6789', ver: 'l1', items: '325 یوسی × ۲ اکانت، 520 الماس', total: 1652880, payment: 'confirmed', ful: 'partial', rows: '۱ از ۳ انجام شد', owner: 'سارا', sel: false },
  { id: '1041', date: '۱۸:۲۲', phone: '0936 ••• 8820', ver: 'l2', items: 'گیفت‌کارت ۵۰ دلاری', total: 4280000, payment: 'confirmed', ful: 'done', rows: '۱ از ۱ انجام شد', owner: 'رضا', sel: false },
  { id: '1039', date: '۱۸:۰۴', phone: '0938 ••• 5512', ver: 'l2', items: '880 سی‌پی × ۳ اکانت', total: 2704000, payment: 'confirmed', ful: 'followup', rows: '۲ از ۳ انجام شد', owner: 'سارا', sel: false },
  { id: '1037', date: '۱۷:۴۸', phone: '0917 ••• 3305', ver: 'none', items: '60 یوسی', total: 89000, payment: 'refunded', ful: 'canceled', rows: 'به کیف پول برگشت', owner: 'رضا', sel: false },
] as const

const chips = [
  { label: 'امروز', on: true },
  { label: 'PUBG Mobile', count: 31 },
  { label: 'Free Fire', count: 19 },
  { label: 'Call of Duty Mobile', count: 8 },
  { label: 'گیفت‌کارت', count: 4 },
]

export default {
  tabsTop: [
    { label: 'همه', count: 62 },
    { label: 'در انتظار پرداخت', count: 3 },
    { label: 'در صف', count: 9 },
    { label: 'نیازمند پیگیری', count: 1 },
    { label: 'برگشت وجه', count: 2 },
    { label: 'انجام‌شده', count: 47 },
  ],
  page: 1,
  pages: 5,
  mobile: {
    chips: chips.slice(0, 3),
    // the mobile board shows six of the orders
    rows: rows.filter((r) => r.id !== '1041' && r.id !== '1037'),
  },
  desktop: {
    chips,
    rows: [...rows],
    shown: '۸ از ۶۲ سفارش امروز',
  },
}
