// Sample data of pages/source/stage5/TicketsMobile.dc.html and TicketsDesktop.dc.html.
import type { ChatSender } from '@/ds/ChatBubble.vue'

/** One thread item: a bubble or an internal note (a note without `author` uses the board's noteAuthor). */
type ThreadItem = { kind: 'bubble' | 'note'; sender?: ChatSender; name?: string; time?: string; text: string; author?: string }

export default {
  title: 'تیکت‌ها',
  tabsTop: [{ label: 'بی‌پاسخ', count: 4 }, { label: 'مال من', count: 2 }, { label: 'منتظر مشتری', count: 3 }, { label: 'بسته' }],
  tabActive: 0,
  searchPlaceholder: 'موضوع، موبایل یا سفارش',
  tickets: [
    { subject: 'یوسی اکانت دوم هنوز نرسیده', orderRef: '1042', rowRef: '2', phone: '0912 345 6789', status: 'open', updated: '۲۵ دقیقه، بی‌پاسخ', unread: true },
    { subject: 'کد گیفت‌کارت کار نمی‌کند', orderRef: '1041', phone: '0935 120 4410', status: 'open', updated: '۱۲ دقیقه، بی‌پاسخ', unread: true },
    { subject: 'سؤال درباره سقف خرید', orderRef: undefined, phone: '0912 345 6789', status: 'waiting', updated: 'دیروز، منتظر مشتری', unread: false },
    { subject: 'تغییر شماره موبایل', orderRef: undefined, phone: '0901 778 2290', status: 'answered', updated: 'دیروز', unread: false },
  ] as { id?: string; subject: string; orderRef?: string; rowRef?: string; phone: string; status: 'open' | 'answered' | 'waiting' | 'closed'; updated: string; unread: boolean; to?: import('vue-router').RouteLocationRaw }[],
  ticket: {
    subject: 'یوسی اکانت دوم هنوز نرسیده',
    customer: 'سارا محمدی',
    orderRef: '1042',
    status: { tone: 'info' as const, label: 'باز، بی‌پاسخ ۲۵ دقیقه' },
    assignee: 'me',
    thread: [
      { kind: 'bubble', sender: 'system', text: 'تیکت ساخته شد، ۲۸ مهر ۱۸:۵۵' },
      { kind: 'bubble', sender: 'agent', name: 'سارا محمدی، مشتری', time: '۱۸:۵۵', text: 'سلام. یوسی اکانت اول رسید ولی اکانت دوم هنوز نه.' },
      { kind: 'note', text: 'ردیف ۲ را برداشتم. بعد از انجام خبر می‌دهم.' },
    ] as ThreadItem[],
    reply: 'سلام سارا جان. ردیف دوم در صف انجام است؛ وضعیتش را در جزئیات سفارش هم می‌بینید.',
  },
  mobile: { noteAuthor: 'یادداشت داخلی، سارا: ' },
  desktop: { noteAuthor: 'یادداشت داخلی، سارا (همکار): ' },
  assignees: [{ value: 'me', label: 'مسئول: من' }, { value: 'sara', label: 'مسئول: سارا' }, { value: 'reza', label: 'مسئول: رضا' }],
  modes: [{ value: 'reply', label: 'پاسخ' }, { value: 'note', label: 'یادداشت داخلی' }],
  mode: 'reply',
  // The board's chips insert their own label; real canned texts insert the rendered text (BIXY-06).
  canned: ['ردیف در صف است', 'برگشت وجه انجام شد', 'آی‌دی را بررسی کنید'].map((t) => ({ title: t, text: t })),
  cust: [
    { label: 'موبایل', value: '0912 345 6789', ltr: true },
    { label: 'سطح احراز', value: 'سطح ۱' },
    { label: 'تیکت‌ها', value: '۲ تیکت' },
  ],
  order: { ref: '1042', rows: '۳ ردیف', status: 'partial' as const, line: 'ردیف ۲: در حال انجام، سارا' },
}
