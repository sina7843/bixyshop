// F-UI-10 (D25): staging review sample of «پرداخت در انتظار تأیید» (no design board yet; DESIGN REVIEW NEEDED).
// The page template is shared with the other results (PaymentResultPage.vue). Same order as the unknown board.
const board = {
  description: 'تأیید بانک معمولاً چند دقیقه طول می‌کشد. این صفحه خودش به‌روز می‌شود.',
  details: [
    { label: 'شماره سفارش', value: '#1042', ltr: true, copy: true },
    { label: 'مبلغ', amount: 1652880 },
  ],
}

export default {
  status: 'pending',
  image: 'States/payment-pending.png',
  title: 'پرداخت در انتظار تأیید',
  cartCount: 3,
  user: 'سارا',
  tab: 3,
  autoCheck: 'بررسی خودکار هر ۱۵ ثانیه (نمونه)',
  mobile: board,
  desktop: board,
}
