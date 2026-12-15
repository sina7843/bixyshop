// Sample data of pages/source/stage5/CustomersMobile.dc.html and CustomersDesktop.dc.html.
import type { FulfillmentStatus } from '@/ds/FulfillmentChip.vue'
import type { VerificationStatus } from '@/ds/VerificationChip.vue'

const ver = (v: VerificationStatus) => v
const ful = (f: FulfillmentStatus) => f

export default {
  page: 1,
  pages: 5,
  mobile: {
    chips: [
      { label: 'همه', count: 2840, on: true },
      { label: 'نزدیک سقف', count: 12 },
      { label: 'سطح ۲', count: 38 },
    ],
    spentTotal: '۱۸٫۹ از ۵۰ میلیون',
  },
  desktop: {
    chips: [
      { label: 'همه', count: 2840, on: true },
      { label: 'نزدیک سقف', count: 12 },
      { label: 'سطح ۱', count: 410 },
      { label: 'سطح ۲', count: 38 },
      { label: 'مسدود', count: 3 },
    ],
    spentTotal: '۱۸٬۹۴۰٬۰۰۰ از ۵۰٬۰۰۰٬۰۰۰',
  },
  // `near`: purchases close to the account cap (warn-coloured bar on the board).
  rows: [
    { name: 'سارا محمدی', phone: '0912 345 6789', ver: ver('l1'), pct: '38%', near: false, spent: '۱۸٫۹ از ۵۰ میلیون', wallet: '۵۰۰٬۰۰۰', last: 'امروز' },
    { name: 'بدون نام', phone: '0935 120 4410', ver: ver('unverified'), pct: '82%', near: true, spent: '۸٫۲ از ۱۰ میلیون', wallet: '۰', last: 'امروز' },
    { name: 'امیر رضایی', phone: '0901 778 2290', ver: ver('l1'), pct: '61%', near: false, spent: '۳۰٫۵ از ۵۰ میلیون', wallet: '۱۲۰٬۰۰۰', last: 'امروز' },
    { name: 'نگار احمدی', phone: '0938 410 5512', ver: ver('l2'), pct: '22%', near: false, spent: '۴۴ از ۲۰۰ میلیون', wallet: '۲٬۴۰۰٬۰۰۰', last: 'امروز' },
    { name: 'بدون نام', phone: '0919 300 0071', ver: ver('unverified'), pct: '9%', near: false, spent: '۰٫۹ از ۱۰ میلیون', wallet: '۰', last: 'امروز' },
    { name: 'محمد کریمی', phone: '0917 882 3305', ver: ver('pending'), pct: '97%', near: true, spent: '۹٫۷ از ۱۰ میلیون', wallet: '۸۹٬۰۰۰', last: 'دیروز' },
    { name: 'زهرا موسوی', phone: '0936 551 8820', ver: ver('l2'), pct: '48%', near: false, spent: '۹۶ از ۲۰۰ میلیون', wallet: '۰', last: '۳ روز پیش' },
  ],
  // The open customer of the board (first row).
  selected: {
    phone: '0912 345 6789',
    name: 'سارا محمدی',
    initial: 'س',
    ver: ver('l1'),
    pct: '38%',
    capNote: 'سقف سطح ۱، تعیین‌شده در تنظیمات (نمونه)',
    detail: [
      { label: 'عضویت', value: '۱۲ فروردین ۱۴۰۵' },
      { label: 'سفارش‌ها', value: '۷ سفارش، ۱ برگشت وجه' },
      { label: 'کیف پول', value: '۵۰۰٬۰۰۰ تومان' },
      { label: 'سقف یک خرید', value: '۵٬۰۰۰٬۰۰۰ تومان' },
    ],
    orders: [
      // D3: unpaid, so not in the queue: the page shows «در انتظار پرداخت» instead of a fulfillment chip.
      { id: '1045', date: 'امروز ۱۸:۵۵', ful: null },
      { id: '1042', date: 'امروز ۱۸:۴۰', ful: ful('partial') },
      { id: '1038', date: '۲۵ مهر', ful: ful('done') },
    ],
  },
}
