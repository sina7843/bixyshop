// s5-admin-limits-levels: sample data of stage5/LimitsMobile.dc.html and stage5/LimitsDesktop.dc.html (same data on both boards).
// All caps, level names and documents are samples; management enters the real ones after launch.
export default {
  ruleOn: true,
  rules: [
    {
      icon: 'receipt',
      title: 'سقف یک خرید',
      desc: 'بیشترین مبلغ هر سبد برای هر سطح',
      hasWindow: false,
      foot: 'سبد بالاتر از سقف سطح فعلی، پیش از پرداخت احراز سطح بعد را می‌خواهد.',
      levels: [
        { status: 'unverified', label: 'احرازنشده', value: '۱٬۰۰۰٬۰۰۰' },
        { status: 'l1', label: 'سطح ۱', value: '۵٬۰۰۰٬۰۰۰' },
        { status: 'l2', label: 'سطح ۲', value: '۲۰٬۰۰۰٬۰۰۰' },
      ],
    },
    {
      icon: 'layers',
      title: 'سقف مجموع خرید حساب',
      desc: 'جمع همه خریدهای یک حساب',
      hasWindow: true,
      foot: 'وقتی مجموع با یک سبد از سقف بگذرد، همان سبد پیش از پرداخت احراز می‌خواهد.',
      levels: [
        { status: 'unverified', label: 'احرازنشده', value: '۱۰٬۰۰۰٬۰۰۰' },
        { status: 'l1', label: 'سطح ۱', value: '۵۰٬۰۰۰٬۰۰۰' },
        { status: 'l2', label: 'سطح ۲', value: '۲۰۰٬۰۰۰٬۰۰۰' },
      ],
    },
  ],
  windows: [
    { value: 'all', label: 'از ابتدای عضویت' },
    { value: '6m', label: '۶ ماه اخیر' },
    { value: '12m', label: '۱۲ ماه اخیر' },
  ],
  window: 'all',
  levels: [
    {
      status: 'l1',
      name: 'سطح ۱',
      count: '۴۱۰ مشتری',
      docs: [
        { label: 'نام و نام خانوادگی', note: 'متن', on: true },
        { label: 'کد ملی', note: '۱۰ رقم', on: true },
        { label: 'تصویر کارت ملی', note: 'تصویر، تا ۵ مگابایت', on: true },
        { label: 'عکس چهره همراه کارت ملی', note: 'تصویر', on: false },
      ],
    },
    {
      status: 'l2',
      name: 'سطح ۲',
      count: '۳۸ مشتری',
      docs: [
        { label: 'همه مدارک سطح ۱', note: 'دوباره پرسیده نمی‌شوند', on: true },
        { label: 'عکس چهره همراه کارت ملی', note: 'تصویر', on: true },
        { label: 'شماره موبایل به نام خود مشتری', note: 'روش بررسی: منتظر تأیید فنی', on: false },
        { label: 'ویدئوی کوتاه احراز', note: 'ویدئو', on: false },
      ],
    },
  ],
  levelTabs: [
    { value: 'l1', label: 'سطح ۱' },
    { value: 'l2', label: 'سطح ۲' },
  ],
  levelTab: 'l1',
  methods: [
    { value: 'manual', label: 'بررسی دستی همکار' },
    { value: 'auto', label: 'سرویس خودکار' },
  ],
  method: 'manual',
  outage: [
    { value: 'manual', label: 'رفتن به صف بررسی دستی', description: 'سبد حفظ می‌شود و همکار مدارک را بررسی می‌کند' },
    { value: 'wait', label: 'منتظر ماندن تا برگشت سرویس', description: 'به مشتری پیام «بررسی کمی طول می‌کشد» نشان داده می‌شود' },
  ],
  outageValue: 'manual',
} as const
