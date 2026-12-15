// Sample data of the board stage3/ResultUnknownMobile.dc.html (no desktop board: desktop reuses it).
const board = {
  description:
    'پاسخ بانک هنوز نرسیده است. تا روشن شدن نتیجه دوباره پرداخت نکنید. این صفحه خودش به‌روز می‌شود و نتیجه را پیامک هم می‌کنیم.',
  details: [
    { label: 'شماره سفارش', value: '#1042', ltr: true, copy: true },
    { label: 'مبلغ', amount: 1652880 },
  ],
}

export default {
  status: 'unknown',
  image: 'States/payment-pending.png',
  title: 'در انتظار پاسخ درگاه',
  cartCount: 3,
  user: 'سارا',
  tab: 3,
  // This board's TabBar shows the cart without a badge, unlike its header.
  tabs: [
    { icon: 'home', label: 'خانه', to: '/' },
    { icon: 'grid', label: 'بازی‌ها', to: '/games' },
    { icon: 'cart', label: 'سبد', to: '/cart' },
    { icon: 'receipt', label: 'سفارش‌ها', to: '/account/orders' },
    { icon: 'user', label: 'حساب', to: '/account/profile' },
  ],
  autoCheck: 'بررسی خودکار هر ۱۵ ثانیه (نمونه)',
  mobile: board,
  desktop: board,
}
