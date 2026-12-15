// Sample data of the design boards stage5/ModulesMobile.dc.html and ModulesDesktop.dc.html (same data on both).
export default {
  future: [
    {
      icon: 'users',
      name: 'رفرال (معرفی دوستان)',
      desc: 'مشتری با کد معرف، دوستانش را دعوت می‌کند.',
      on: false,
      rules: [
        { label: 'پاداش معرف', value: 'تعریف نشده' },
        { label: 'شرط پاداش', value: 'تعریف نشده' },
        { label: 'سقف دعوت', value: 'تعریف نشده' },
      ],
      note: 'تا مدیریت پاداش و شرط‌ها را تعریف نکند، خاموش بماند. در این حالت هیچ مسیری به مشتری نشان داده نمی‌شود.',
    },
    {
      icon: 'gift',
      name: 'سطح وفاداری',
      desc: 'سطح مشتری با خریدهای بیشتر بالا می‌رود.',
      on: false,
      rules: [
        { label: 'امتیاز هر خرید', value: 'تعریف نشده' },
        { label: 'شرط ارتقا', value: 'تعریف نشده' },
        { label: 'پاداش هر سطح', value: 'تعریف نشده' },
      ],
      note: 'تا مدیریت امتیاز و سطح‌ها را تعریف نکند، خاموش بماند.',
    },
  ],
  active: [
    { icon: 'chat', name: 'چت آنلاین', desc: 'برای مهمان و عضو', on: true },
    { icon: 'ticket', name: 'تیکت پشتیبانی', desc: 'بدون پیوست', on: true },
    { icon: 'sms', name: 'پیامک وضعیت سفارش', desc: 'رویدادها در «متن‌ها و پیامک‌ها» تنظیم می‌شوند', on: true },
    { icon: 'percent', name: 'کد تخفیف', desc: 'در سبد خرید', on: true },
  ],
}
