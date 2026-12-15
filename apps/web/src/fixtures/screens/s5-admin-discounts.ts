// Sample data of pages/source/stage5/DiscountsMobile.dc.html and DiscountsDesktop.dc.html.
export default {
  tabsTop: [
    { label: 'کدهای تخفیف', count: 5 },
    { label: 'تخفیف بسته‌ها', count: 2 },
  ],
  chips: [
    { label: 'فعال', count: 2, on: true },
    { label: 'زمان‌بندی‌شده', count: 1 },
    { label: 'تمام‌شده', count: 2 },
  ],
  kinds: [
    { value: 'percent', label: 'درصد' },
    { value: 'fixed', label: 'مبلغ ثابت' },
  ],
  // D12: scope of a code; the game/package picker for the «انتخابی» scopes comes with BIXY-03 (stage note).
  scopes: [
    { value: 'all', label: 'همه بازی‌ها' },
    { value: 'games', label: 'بازی‌های انتخابی' },
    { value: 'packages', label: 'بسته‌های انتخابی' },
  ],
  codes: [
    { code: 'PAEEZ10', range: '۱ تا ۳۰ آبان', value: '۱۰٪ تا ۱۰۰ هزار', rule: 'سبد بالای ۳۰۰ هزار، یک بار', used: '۸۴ از ۵۰۰', state: 'فعال', tone: 'ok', sel: true },
    { code: 'FIRST50', range: 'بدون پایان', value: '۵۰ هزار تومان', rule: 'فقط اولین خرید', used: '۴۱۲', state: 'فعال', tone: 'ok', sel: false },
    { code: 'YALDA', range: '۲۵ تا ۳۰ آذر', value: '۱۵٪ تا ۲۰۰ هزار', rule: 'همه بازی‌ها', used: '۰ از ۱۰۰۰', state: 'زمان‌بندی‌شده', tone: 'info', sel: false },
    { code: 'FF20', range: '۱ تا ۱۰ مهر', value: '۲۰٪ تا ۵۰ هزار', rule: 'فقط Free Fire', used: '۳۰۰ از ۳۰۰', state: 'تمام‌شده', tone: 'neutral', sel: false },
    { code: 'MEHR5', range: '۱ تا ۳۰ مهر', value: '۵٪', rule: 'همه بازی‌ها', used: '۱٬۲۰۴', state: 'تمام‌شده', tone: 'neutral', sel: false },
  ],
  // the «کد جدید» form of the desktop board
  form: {
    active: true,
    code: 'PAEEZ10',
    kind: 'percent',
    amount: '۱۰',
    amountSuffix: '٪',
    cap: '۱۰۰٬۰۰۰',
    minCart: '۳۰۰٬۰۰۰',
    scope: 'all',
    start: '۱ آبان',
    end: '۳۰ آبان',
    oncePerCustomer: true,
    stackOnSale: false,
    totalUses: '۵۰۰',
  },
} as const
