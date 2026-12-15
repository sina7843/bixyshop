// Sample data of the design boards stage3/OrderMobile.dc.html and OrderDesktop.dc.html (same data on both).
export default {
  user: 'سارا',
  cartCount: 0,
  orderNo: '#1042',
  payment: 'confirmed' as const,
  meta: '۲۸ مهر، ۱۸:۴۰، ۳ ردیف، ۱ ردیف واریز شد',
  rows: [
    { index: 1, of: 3, pkg: '325 یوسی', game: 'PUBG Mobile', account: [{ label: 'آی‌دی بازی', value: '5123456789', ltr: true }], payment: 'confirmed' as const, fulfillment: 'done' as const, updated: 'واریز شد، ۲۸ مهر، ۱۹:۰۲' },
    { index: 2, of: 3, pkg: '325 یوسی', game: 'PUBG Mobile', account: [{ label: 'آی‌دی بازی', value: '5198700112', ltr: true }], payment: 'confirmed' as const, fulfillment: 'progress' as const, updated: 'در حال انجام، ۴ دقیقه پیش' },
    { index: 3, of: 3, pkg: '520 الماس', game: 'Free Fire', account: [{ label: 'آی‌دی بازی', value: '884120931', ltr: true }], payment: 'confirmed' as const, fulfillment: 'queue' as const, updated: 'در صف انجام' },
  ],
  // V-04 staging state `?state=login` (display review only; totals are not recomputed): «رمز» is masked by the server.
  loginRow: { index: 4, of: 4, pkg: '1800 یوسی', game: 'PUBG Mobile', account: [{ label: 'ایمیل یا شماره‌ی اکانت', value: 'player@example.com', ltr: true }, { label: 'رمز', value: '••••••', ltr: false }, { label: 'نوع ورود', value: 'گوگل', ltr: false }], payment: 'confirmed' as const, fulfillment: 'progress' as const, updated: 'در حال انجام، همین الان' },
  pay: {
    total: 1652880,
    fromWallet: 500000,
    fromGateway: 1152880,
    coupon: 'BIXY50',
    gatewayRef: 'AB12-99821',
  },
}
