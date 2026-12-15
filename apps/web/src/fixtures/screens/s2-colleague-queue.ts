// Sample data of the design boards pages/source/stage2/QueueMobile.dc.html and QueueDesktop.dc.html.
const chips = [
  { label: 'بدون مسئول', count: 7, on: true },
  { label: 'PUBG Mobile', count: 5 },
  { label: 'Free Fire', count: 3 },
]
const notice = {
  title: 'این ردیف را همکار دیگری برداشت',
  text: 'ردیف ‎#1040-1 را رضا چند ثانیه زودتر برداشت. ردیف بعدی صف را بردارید.',
}

export default {
  title: 'صف مشترک',
  lead: 'ردیف‌هایی که پرداختشان تأیید شده و منتظر انجام‌اند. هر ردیف یک بسته برای یک اکانت است.',
  mobile: {
    header: { title: 'پنل همکاران', user: 'سارا، انجام سفارش', notifications: 3 },
    tabs: [
      { label: 'در صف', count: 9 },
      { label: 'مال من', count: 2 },
      { label: 'پیگیری', count: 1 },
    ],
    chips,
    notice,
    cards: [
      { orderId: '1042', row: 2, of: 3, game: 'PUBG Mobile', service: 'یوسی', pkg: '325 یوسی', account: '5198700112', payment: 'confirmed', verification: 'l1', fulfillment: 'queue', owner: '', ago: '۴ دقیقه پیش', state: 'free' },
      { orderId: '1043', row: 1, of: 1, game: 'Free Fire', service: '', pkg: '520 الماس', account: '884120931', payment: 'confirmed', verification: 'none', fulfillment: 'queue', owner: '', ago: '۶ دقیقه پیش', state: 'free' },
      { orderId: '1042', row: 1, of: 3, game: 'PUBG Mobile', service: 'یوسی', pkg: '325 یوسی', account: '5123456789', payment: 'confirmed', verification: 'l1', fulfillment: 'progress', owner: 'شما', ago: '۱۲ دقیقه پیش', state: 'mine' },
      { orderId: '1040', row: 1, of: 1, game: 'Free Fire', service: '', pkg: '520 الماس', account: '772300118', payment: 'confirmed', verification: 'none', fulfillment: 'progress', owner: 'رضا', ago: 'همین الان', state: 'taken' },
    ],
    // V-04 staging state `?state=login`: a login-delivery row in progress for you (it has a «رمز» field).
    loginCard: { orderId: '1047', row: 1, of: 1, game: 'PUBG Mobile', service: 'یوسی', pkg: '1800 یوسی', account: 'player@example.com', payment: 'confirmed', verification: 'l1', fulfillment: 'progress', owner: 'شما', ago: 'همین الان', state: 'mine', secret: true },
    tabBar: [
      { icon: 'layers', label: 'صف', badge: 9, to: '/admin/queue' },
      { icon: 'receipt', label: 'سفارش‌ها', to: '/admin/orders' },
      { icon: 'shield', label: 'احراز', badge: 3, to: '/admin/verification' },
      { icon: 'chat', label: 'پشتیبانی', badge: 4, to: '/admin/tickets' },
      // No destination: the «بیشتر» button opens the admin menu sheet (S-05).
      { icon: 'menu', label: 'بیشتر' },
    ],
  },
  desktop: {
    // The board is drawn for one colleague: their own sidebar (title, person, permissions).
    panel: {
      title: 'پنل همکاران',
      user: 'سارا',
      role: 'همکار انجام سفارش',
      sections: [
        { title: 'سفارش‌ها', items: [{ icon: 'layers', label: 'صف مشترک', active: true, badge: 9, to: '/admin/queue' }, { icon: 'receipt', label: 'سفارش‌ها', to: '/admin/orders' }] },
        { title: 'فروشگاه', items: [{ icon: 'grid', label: 'بازی‌ها و خدمات', to: '/admin/products' }, { icon: 'dollar', label: 'گروه‌های نرخ', locked: true }, { icon: 'percent', label: 'تخفیف‌ها', locked: true }] },
        { title: 'مشتریان', items: [{ icon: 'users', label: 'مشتریان', to: '/admin/customers' }, { icon: 'shield', label: 'بررسی احراز', badge: 3, to: '/admin/verification' }] },
        { title: 'پشتیبانی', items: [{ icon: 'chat', label: 'چت و تیکت', badge: 4, to: '/admin/tickets' }] },
      ],
    },
    stats: [
      { icon: 'layers', tone: 'brand', label: 'در صف', value: '۹', hint: '۷ ردیف بدون مسئول' },
      { icon: 'user', tone: 'brand', label: 'مال من', value: '۲', hint: '' },
      { icon: 'alert', tone: 'warn', label: 'نیازمند پیگیری', value: '۱', hint: '' },
      { icon: 'check-circle', tone: 'ok', label: 'واریز شد امروز', value: '۲۳', hint: '' },
    ],
    tabs: [{ label: 'در صف', count: 9 }, { label: 'مال من', count: 2 }, { label: 'نیازمند پیگیری', count: 1 }, { label: 'واریز شده' }],
    search: 'جست‌وجوی سفارش، آی‌دی یا بازی',
    chips,
    notice,
    rows: [
      { id: '1042-2', orderId: '1042', rowFa: '۲ از ۳', ago: '۴ دقیقه پیش', pkg: '325 یوسی', game: 'PUBG Mobile', account: '5198700112', payment: 'confirmed', verification: 'l1', fulfillment: 'queue', owner: '—', state: 'free' },
      { id: '1043-1', orderId: '1043', rowFa: '۱ از ۱', ago: '۶ دقیقه پیش', pkg: '520 الماس', game: 'Free Fire', account: '884120931', payment: 'confirmed', verification: 'none', fulfillment: 'queue', owner: '—', state: 'free' },
      { id: '1044-1', orderId: '1044', rowFa: '۱ از ۲', ago: '۸ دقیقه پیش', pkg: '660 یوسی', game: 'PUBG Mobile', account: '5100022231', payment: 'confirmed', verification: 'l1', fulfillment: 'queue', owner: '—', state: 'free' },
      { id: '1042-1', orderId: '1042', rowFa: '۱ از ۳', ago: '۱۲ دقیقه پیش', pkg: '325 یوسی', game: 'PUBG Mobile', account: '5123456789', payment: 'confirmed', verification: 'l1', fulfillment: 'progress', owner: 'شما', state: 'mine' },
      { id: '1039-1', orderId: '1039', rowFa: '۱ از ۳', ago: '۳۴ دقیقه پیش', pkg: '880 سی‌پی', game: 'Call of Duty Mobile', account: '6620001934', payment: 'confirmed', verification: 'l2', fulfillment: 'followup', owner: 'شما', state: 'mine' },
      { id: '1040-1', orderId: '1040', rowFa: '۱ از ۱', ago: 'همین الان', pkg: '520 الماس', game: 'Free Fire', account: '772300118', payment: 'confirmed', verification: 'none', fulfillment: 'progress', owner: 'رضا', state: 'taken' },
    ],
    // V-04 staging state `?state=login` (see mobile.loginCard).
    loginRow: { id: '1047-1', orderId: '1047', rowFa: '۱ از ۱', ago: 'همین الان', pkg: '1800 یوسی', game: 'PUBG Mobile', account: 'player@example.com', payment: 'confirmed', verification: 'l1', fulfillment: 'progress', owner: 'شما', state: 'mine', secret: true },
    page: 1,
    pages: 2,
  },
} as const
