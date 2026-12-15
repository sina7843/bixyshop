// Sample data of the boards stage3/ResultCanceledMobile.dc.html and ResultCanceledDesktop.dc.html.
const description = 'پرداخت را در درگاه لغو کردید. سفارشی ثبت نشد، مبلغی کم نشد و سبد شما (۳ ردیف) دست‌نخورده است.'
const status = { label: 'وضعیت', value: 'لغوشده در درگاه، بدون کسر مبلغ' }

export default {
  status: 'canceled',
  image: 'States/payment-failed.png',
  title: 'پرداخت لغو شد',
  cartCount: 3,
  user: 'سارا',
  tab: 2,
  mobile: { description, details: [{ label: 'مبلغ', amount: 1652880 }, status] },
  desktop: {
    description,
    details: [{ label: 'مبلغ سبد', amount: 1652880 }, status],
    note: 'پیش از پرداخت دوباره، قیمت‌ها و احراز لازم دوباره بررسی می‌شوند.',
  },
}
