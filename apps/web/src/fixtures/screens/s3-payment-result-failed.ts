// Sample data of the board stage3/ResultFailedMobile.dc.html (no desktop board: desktop reuses it).
const board = {
  description:
    'سفارشی ثبت نشد و سبد شما (۳ ردیف) دست‌نخورده است. سهم کیف پول کم نشد. اگر مبلغی از حساب بانکی شما کم شده، بانک آن را برمی‌گرداند (مدت دقیق: منتظر تأیید فنی).',
  details: [
    { label: 'مبلغ', amount: 1652880 },
    { label: 'کد پیگیری درگاه', value: 'AB12-99822', ltr: true, copy: true },
  ],
}

export default {
  status: 'failed',
  image: 'States/payment-failed.png',
  title: 'پرداخت انجام نشد',
  cartCount: 3,
  user: 'سارا',
  tab: 2,
  mobile: board,
  desktop: board,
}
