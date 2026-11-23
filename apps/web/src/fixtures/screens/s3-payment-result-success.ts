// Sample data of the boards stage3/ResultMobile.dc.html and ResultDesktop.dc.html.
const details = [
  { label: 'شماره سفارش', value: '#1042', ltr: true, copy: true },
  { label: 'مبلغ پرداخت‌شده', amount: 1652880 },
  { label: 'از کیف پول', amount: 500000 },
  { label: 'از درگاه', amount: 1152880 },
  { label: 'کد پیگیری درگاه', value: 'AB12-99821', ltr: true, copy: true },
]
const note = '«پرداخت تأیید شده» یعنی مبلغ دریافت شد. انجام هر بسته در بازی جدا اطلاع داده می‌شود.'

export default {
  status: 'success',
  image: 'States/payment-success.png',
  title: 'پرداخت تأیید شد',
  orderId: '1042',
  cartCount: 0,
  user: 'سارا',
  tab: 3,
  mobile: {
    description: 'سفارش ‎#1042 ثبت شد و هر ۳ ردیف آن در صف انجام است. وضعیت هر ردیف را جدا در «سفارش‌ها» می‌بینید.',
    details,
    note,
  },
  desktop: {
    description: 'سفارش ‎#1042 ثبت شد و هر ۳ ردیف آن در صف انجام است. وضعیت هر ردیف را جدا دنبال کنید.',
    details,
    note,
  },
  rows: [
    { index: 1, of: 3, pkg: '325 یوسی', game: 'PUBG Mobile', account: [{ label: 'آی‌دی بازی', value: '5123456789', ltr: true }], payment: 'confirmed', fulfillment: 'queue', updated: 'در صف انجام' },
    { index: 2, of: 3, pkg: '325 یوسی', game: 'PUBG Mobile', account: [{ label: 'آی‌دی بازی', value: '5198700112', ltr: true }], payment: 'confirmed', fulfillment: 'queue', updated: 'در صف انجام' },
    { index: 3, of: 3, pkg: '520 الماس', game: 'Free Fire', account: [{ label: 'آی‌دی بازی', value: '884120931', ltr: true }], payment: 'confirmed', fulfillment: 'queue', updated: 'در صف انجام' },
  ],
}
