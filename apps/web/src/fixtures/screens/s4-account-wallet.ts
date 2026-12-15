// Sample data of pages/source/stage4/PanelWalletMobile.dc.html and PanelWalletDesktop.dc.html.
const amounts = [
  { value: '200000', label: '۲۰۰ هزار' },
  { value: '500000', label: '۵۰۰ هزار' },
  { value: '1000000', label: '۱ میلیون' },
  { value: '2000000', label: '۲ میلیون' },
]

export default {
  cartCount: 0,
  user: 'حساب من',
  balance: 500000,
  topUp: { amount: '500000', min: 50000, help: 'کمینه ۵۰٬۰۰۰ تومان (نمونه)' },
  mobile: { amounts: amounts.slice(0, 3) },
  desktop: { amounts },
  kinds: [
    { value: 'all', label: 'همه' },
    { value: 'in', label: 'شارژ و برگشت وجه' },
    { value: 'out', label: 'پرداخت' },
  ],
  // amount: signed toman (in = +, out = −); balance: wallet balance after the transaction.
  tx: [
    { kind: 'in', icon: 'plus', title: 'شارژ کیف پول', ref: 'TX-88213', date: '۲۸ مهر، ۱۸:۲۰', amount: 212300, balance: 500000 },
    { kind: 'out', icon: 'receipt', title: 'پرداخت سفارش 1038', ref: 'TX-88102', date: '۲۵ مهر، ۱۱:۰۵', amount: -412300, balance: 287700 },
    { kind: 'in', icon: 'refresh', title: 'برگشت وجه سفارش 1024', ref: 'TX-87960', date: '۱۰ مهر، ۲۲:۴۰', amount: 639120, balance: 700000 },
    { kind: 'out', icon: 'receipt', title: 'پرداخت سفارش 1024', ref: 'TX-87944', date: '۱۰ مهر، ۲۰:۱۵', amount: -639120, balance: 60880 },
    { kind: 'in', icon: 'plus', title: 'شارژ کیف پول', ref: 'TX-87901', date: '۹ مهر، ۱۳:۳۰', amount: 700000, balance: 700000 },
  ],
  page: 1,
  pages: 3,
}
