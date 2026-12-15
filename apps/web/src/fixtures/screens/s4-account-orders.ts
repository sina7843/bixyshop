// Sample data of pages/source/stage4/PanelOrdersMobile.dc.html and PanelOrdersDesktop.dc.html.
import type { OrderPaymentStatus } from '@/ds/OrderCard.vue'
import type { VerificationStatus } from '@/ds/VerificationChip.vue'

interface Order {
  id: string
  date: string
  total: number
  payment: OrderPaymentStatus
  done: number
  rows: number
  items: string[]
  /** DS-06: the order never reached or left the queue; D36: refunded/canceled count as «انجام‌شده» */
  status?: 'unpaid' | 'failed' | 'refunded' | 'canceled'
}

const orders: Order[] = [
  { id: '1042', date: '۲۸ مهر، ۱۸:۴۰', total: 1652880, payment: 'confirmed', done: 1, rows: 3, items: ['325 یوسی × ۲ اکانت', '520 الماس Free Fire'] },
  { id: '1038', date: '۲۵ مهر', total: 412300, payment: 'confirmed', done: 1, rows: 1, items: ['520 الماس Free Fire'] },
  { id: '1031', date: '۱۹ مهر', total: 1278240, payment: 'confirmed', done: 2, rows: 2, items: ['325 یوسی × ۲ اکانت'] },
  { id: '1024', date: '۱۰ مهر', total: 639120, payment: 'refunded', status: 'refunded', done: 0, rows: 1, items: ['325 یوسی، برگشت به کیف پول'] },
]

export default {
  cartCount: 0,
  user: 'حساب من',
  walletBalance: 500000,
  verification: 'l1' as VerificationStatus,
  filters: [
    { label: 'همه', count: 7 },
    { label: 'در حال انجام', count: 1 },
    { label: 'انجام‌شده', count: 6 },
  ],
  mobile: { orders: orders.slice(0, 3), page: 1, pages: 3 },
  desktop: { orders, page: 1, pages: 2 },
}
