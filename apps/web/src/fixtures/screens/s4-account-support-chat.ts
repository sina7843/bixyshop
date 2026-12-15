// Sample data of the design board PanelChatMobile.dc.html (the only board of this screen).
export default {
  subject: 'یوسی اکانت دوم هنوز نرسیده',
  orderNo: '#1042',
  rowNo: '2', // D20: the ticket names the order and the row
  status: { tone: 'ok' as const, label: 'پاسخ داده شد' },
  messages: [
    { sender: 'system' as const, text: 'تیکت ساخته شد، ۲۸ مهر ۱۸:۵۵' },
    { sender: 'me' as const, time: '۱۸:۵۵', text: 'سلام. یوسی اکانت اول رسید ولی اکانت دوم هنوز نه.' },
    { sender: 'agent' as const, name: 'نیلوفر، پشتیبانی', time: '۱۹:۰۲', text: 'سلام سارا جان. ردیف دوم در صف انجام است؛ وضعیتش را در جزئیات سفارش هم می‌بینید.' },
    { sender: 'agent' as const, name: 'نیلوفر، پشتیبانی', time: '۱۹:۰۳', text: 'اگر انجام نشد، مبلغ همان ردیف به کیف پولتان برمی‌گردد.' },
    { sender: 'me' as const, time: '۱۹:۰۴', text: 'ممنون، منتظر می‌مانم.' },
  ],
}
