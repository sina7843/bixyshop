// Sample data of the boards stage5/WalletMobile.dc.html and stage5/WalletDesktop.dc.html.
// The stat cards differ between the boards; the rest is the same data.
export default {
  mobile: {
    stats: [
      { icon: 'wallet', tone: 'brand', label: 'همه کیف پول‌ها', value: '۱۸۴٫۲ میلیون', hint: '' },
      { icon: 'alert', tone: 'warn', label: 'برگشت وجه منتظر', value: '۱', hint: '' },
    ],
  },
  desktop: {
    stats: [
      { icon: 'wallet', tone: 'brand', label: 'موجودی همه کیف پول‌ها (تومان)', value: '۱۸۴٬۲۰۰٬۰۰۰', hint: '' },
      { icon: 'plus', tone: 'ok', label: 'شارژ امروز (تومان)', value: '۶٬۸۰۰٬۰۰۰', hint: '۲۱ تراکنش' },
      { icon: 'refresh', tone: 'brand', label: 'برگشت وجه امروز (تومان)', value: '۱٬۰۵۱٬۴۲۰', hint: '۳ ردیف' },
      { icon: 'alert', tone: 'warn', label: 'برگشت وجه منتظر تأیید', value: '۱', hint: '' },
    ],
  },
  kinds: [{ label: 'همه' }, { label: 'شارژ' }, { label: 'پرداخت' }, { label: 'برگشت وجه' }, { label: 'اصلاح دستی' }],
  // D7: the refund of 1037 row 1 is completed (TX-88281), so only 1039 row 3 waits. Its amount is that row's own paid
  // price (order 1039 = 3 × 880 CP at 901,300 = 2,703,900 in s5-admin-orders), never a rounded share of the total.
  pending: [
    { title: 'سفارش 1039، ردیف ۳ (880 سی‌پی)', order: '1039', meta: 'انجام نشد، سارا ثبت کرد، ۸ دقیقه پیش', amount: 901300 },
  ],
  // D29: every transaction shows its status: done «انجام‌شده» / failed «ناموفق» / unknown «نامشخص».
  tx: [
    { ref: 'TX-88301', date: '۱۸:۵۸', phone: '0935 ••• 4410', note: 'سفارش 1046', kind: 'پرداخت', tone: 'neutral', amount: '−۴۸۰٬۰۰۰', credit: false, by: 'سیستم', status: 'done' },
    { ref: 'TX-88299', date: '۱۸:۵۰', phone: '0901 ••• 2290', note: 'درگاه', kind: 'شارژ', tone: 'ok', amount: '+۱٬۰۰۰٬۰۰۰', credit: true, by: 'سیستم', status: 'done' },
    { ref: 'TX-88290', date: '۱۸:۴۰', phone: '0912 ••• 6789', note: 'سفارش 1042', kind: 'پرداخت', tone: 'neutral', amount: '−۵۰۰٬۰۰۰', credit: false, by: 'سیستم', status: 'done' },
    { ref: 'TX-88281', date: '۱۸:۲۲', phone: '0917 ••• 3305', note: 'سفارش 1037، ردیف ۱', kind: 'برگشت وجه', tone: 'info', amount: '+۸۹٬۰۰۰', credit: true, by: 'رضا، تأیید مریم', status: 'done' },
    { ref: 'TX-88270', date: '۱۷:۵۵', phone: '0938 ••• 5512', note: 'جبران تأخیر سفارش 1039', kind: 'اصلاح دستی', tone: 'warn', amount: '+۵۰٬۰۰۰', credit: true, by: 'مریم', status: 'done' },
    { ref: 'TX-88262', date: '۱۷:۴۰', phone: '0936 ••• 8820', note: 'درگاه', kind: 'شارژ', tone: 'ok', amount: '+۲٬۰۰۰٬۰۰۰', credit: true, by: 'سیستم', status: 'done' },
    { ref: 'TX-88250', date: '۱۷:۱۲', phone: '0919 ••• 0071', note: 'سفارش 1035', kind: 'پرداخت', tone: 'neutral', amount: '−۱۸۹٬۰۰۰', credit: false, by: 'سیستم', status: 'done' },
  ],
  pages: 5,
  adjust: {
    kinds: [{ value: 'add', label: 'افزایش' }, { value: 'sub', label: 'کاهش' }],
    kind: 'add',
    phone: '0912 345 6789',
    customer: 'سارا محمدی، موجودی ۵۰۰٬۰۰۰ تومان',
    // D8: a «کاهش» above this balance is refused in the form (the server checks again).
    balance: 500000,
    amount: '۵۰٬۰۰۰',
    reasonPlaceholder: 'مثلاً: جبران تأخیر سفارش 1039',
  },
} as const
