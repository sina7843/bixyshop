// s5-admin-legacy-import: sample data of pages/source/stage5/LegacyMobile.dc.html + LegacyDesktop.dc.html.
type Tone = 'ok' | 'warn' | 'err' | 'info'
type Row = { row: string; phone: string; name: string; old?: string; level?: string; state: string; tone: Tone; icon: string; note: string }

export default {
  steps: [
    { title: 'بارگذاری فایل', state: 'done' },
    { title: 'نگاشت ستون‌ها', state: 'done' },
    { title: 'پیش‌نمایش و بررسی', state: 'current' },
    { title: 'ثبت', state: 'todo' },
  ] as { title: string; state: 'done' | 'current' | 'todo' }[],
  file: { name: 'customers-wordpress.xlsx', metaMobile: '۱٬۲۴۸ ردیف', metaDesktop: '۱٬۲۴۸ ردیف، بارگذاری ۲ دقیقه پیش', state: 'خوانده شد' },
  counts: [
    { n: '۱٬۱۹۴', label: 'آماده ورود', tone: 'ok', icon: 'check-circle' },
    { n: '۳۱', label: 'شماره تکراری', tone: 'warn', icon: 'alert' },
    { n: '۱۷', label: 'ردیف نامعتبر', tone: 'err', icon: 'x-circle' },
    { n: '۶', label: 'حساب موجود', tone: 'info', icon: 'info' },
  ] as { n: string; label: string; tone: Tone; icon: string }[],
  previewTabs: [
    { label: 'همه', count: 1248 },
    { label: 'مشکل‌دار', count: 48 },
  ],
  page: 1,
  pages: 5,
  mobile: {
    rows: [
      { row: '5', phone: '0938 410 5512', name: 'نگار احمدی', state: 'تکراری', tone: 'warn', icon: 'alert', note: 'همان شماره در ردیف 4 هم هست. یکی وارد می‌شود.' },
      { row: '6', phone: '912 778', name: 'امیر', state: 'نامعتبر', tone: 'err', icon: 'x-circle', note: 'شماره کامل نیست. در فایل اصلاح کنید.' },
      { row: '2', phone: '0912 345 6789', name: 'سارا محمدی', state: 'حساب موجود', tone: 'info', icon: 'info', note: 'حساب از قبل هست و سطح فعلی‌اش حفظ می‌شود.' },
    ] as Row[],
  },
  desktop: {
    rows: [
      { row: '2', phone: '0912 345 6789', name: 'سارا محمدی', old: 'verified_basic', level: 'سطح ۱', state: 'حساب موجود', tone: 'info', icon: 'info', note: 'سطح فعلی حفظ می‌شود' },
      { row: '3', phone: '0935 120 4410', name: 'بدون نام', old: 'none', level: 'احرازنشده', state: 'آماده', tone: 'ok', icon: 'check-circle', note: '' },
      { row: '4', phone: '0938 410 5512', name: 'نگار احمدی', old: 'verified_full', level: 'سطح ۲', state: 'آماده', tone: 'ok', icon: 'check-circle', note: '' },
      { row: '5', phone: '0938 410 5512', name: 'نگار احمدی', old: 'verified_full', level: 'سطح ۲', state: 'تکراری', tone: 'warn', icon: 'alert', note: 'همان شماره در ردیف 4' },
      { row: '6', phone: '912 778', name: 'امیر', old: 'pending', level: 'احرازنشده', state: 'نامعتبر', tone: 'err', icon: 'x-circle', note: 'شماره کامل نیست' },
      { row: '7', phone: '0901 778 2290', name: 'امیر رضایی', old: 'verified_basic', level: 'سطح ۱', state: 'آماده', tone: 'ok', icon: 'check-circle', note: '' },
    ] as Row[],
  },
  maps: [
    { col: 'billing_phone', val: 'phone', opts: [{ value: 'phone', label: 'شماره موبایل' }, { value: 'skip', label: 'وارد نشود' }] },
    { col: 'first_name + last_name', val: 'name', opts: [{ value: 'name', label: 'نام' }, { value: 'skip', label: 'وارد نشود' }] },
    { col: 'kyc_level', val: 'level', opts: [{ value: 'level', label: 'سطح احراز' }, { value: 'skip', label: 'وارد نشود' }] },
    { col: 'user_registered', val: 'joined', opts: [{ value: 'joined', label: 'تاریخ عضویت' }, { value: 'skip', label: 'وارد نشود' }] },
  ],
  levelOpts: [
    { value: 'none', label: 'احرازنشده' },
    { value: 'l1', label: 'سطح ۱' },
    { value: 'l2', label: 'سطح ۲' },
  ],
  levels: [
    { old: 'verified_full', val: 'l2' },
    { old: 'verified_basic', val: 'l1' },
    { old: 'pending', val: 'none' },
  ],
  confirm: { checked: true, by: 'مریم، مدیر فروشگاه' },
  importLabel: 'ورود ۱٬۱۹۴ پروفایل',
  reportLabel: 'گزارش ۴۸ ردیف مشکل‌دار',
  manual: { phone: '0912 004 7731', name: 'رضا نوری', level: 'l1' },
}
