// Sample data of pages/source/stage4/PanelSupportMobile.dc.html and PanelSupportDesktop.dc.html.
import type { ChatSender } from '@/ds/ChatBubble.vue'
import type { Tone } from '@/ds/StatusChip.vue'
import type { TicketStatus } from '@/ds/TicketItem.vue'

interface Ticket {
  id: string // route key only, the boards do not show a ticket number
  subject: string
  orderRef?: string
  rowRef?: string
  status: TicketStatus
  updated: string
  unread?: boolean
}

interface Message {
  sender: ChatSender
  name?: string
  time?: string
  text: string
}

const tickets: Ticket[] = [
  { id: '1', subject: 'یوسی اکانت دوم هنوز نرسیده', orderRef: '1042', rowRef: '2', status: 'answered', updated: '۱۰ دقیقه پیش', unread: true },
  { id: '2', subject: 'سؤال درباره سقف خرید', status: 'waiting', updated: 'دیروز' },
  { id: '3', subject: 'برگشت وجه سفارش 1024', orderRef: '1024', status: 'closed', updated: '۱۱ مهر' },
]

const messages: Message[] = [
  { sender: 'system', text: 'تیکت ساخته شد، ۲۸ مهر ۱۸:۵۵' },
  { sender: 'me', time: '۱۸:۵۵', text: 'سلام. یوسی اکانت اول رسید ولی اکانت دوم هنوز نه.' },
  { sender: 'agent', name: 'نیلوفر، پشتیبانی', time: '۱۹:۰۲', text: 'سلام سارا جان. ردیف دوم در صف انجام است؛ وضعیتش را در جزئیات سفارش هم می‌بینید.' },
  { sender: 'agent', name: 'نیلوفر، پشتیبانی', time: '۱۹:۰۳', text: 'اگر انجام نشد، مبلغ همان ردیف به کیف پولتان برمی‌گردد.' },
  { sender: 'me', time: '۱۹:۰۴', text: 'ممنون، منتظر می‌مانم.' },
]

export default {
  // F-UI-06 new-ticket form: the customer's orders (rows = row count; same orders as s4-account-orders).
  orders: [
    { id: '1042', date: '۲۸ مهر', rows: 3 },
    { id: '1038', date: '۲۵ مهر', rows: 1 },
    { id: '1031', date: '۱۹ مهر', rows: 2 },
    { id: '1024', date: '۱۰ مهر', rows: 1 },
  ],
  cartCount: 0,
  user: 'حساب من',
  // D21: the «باز» / «بسته» tab counts come from the tickets' status (SupportPage).
  tickets,
  faq: [
    { q: 'سفارشم چقدر طول می‌کشد؟', a: 'زمان انجام به بازی و بسته بستگی دارد. وضعیت هر ردیف را در جزئیات سفارش می‌بینید.' },
    { q: 'اگر سفارش انجام نشود چه می‌شود؟', a: 'مبلغ آن ردیف به کیف پول شما برمی‌گردد و در خرید بعدی قابل استفاده است.' },
    { q: 'چرا برای این خرید احراز خواسته شد؟', a: 'وقتی مبلغ یک خرید یا مجموع خریدهای حساب از سقف تعیین‌شده بگذرد، احراز لازم می‌شود.' },
  ],
  // mobile board: response-hours card
  hours: { title: 'ساعت پاسخ‌گویی', text: 'هر روز ۹ تا ۲۴ (نمونه). پاسخ تیکت را با پیامک هم خبر می‌دهیم.' },
  // desktop board: the open ticket beside the list
  thread: {
    ticketId: '1',
    subject: 'یوسی اکانت دوم هنوز نرسیده',
    orderRef: '1042',
    rowRef: '2',
    created: '۲۸ مهر',
    statusTone: 'ok' as Tone,
    statusLabel: 'پاسخ داده شد',
    messages,
    note: 'تیکت پیوست ندارد. ساعت پاسخ‌گویی: هر روز ۹ تا ۲۴ (نمونه).',
  },
}
