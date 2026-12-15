// DS-09: the unread dot has a text for screen readers.
import { describe, expect, it } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import TicketItem from './TicketItem.vue'

const item = (props: Record<string, unknown>) => renderToString(createSSRApp({ render: () => h(TicketItem, { subject: 'سؤال', ...props }) }))

describe('TicketItem', () => {
  it('unread: visually hidden «پاسخ خوانده‌نشده»', async () => {
    expect(await item({ unread: true })).toMatch(/<span class="bx-sr">\s*پاسخ خوانده‌نشده<\/span>/)
    expect(await item({})).not.toContain('پاسخ خوانده‌نشده')
  })
  it('D20: order and row, Latin digits in bdi, no «·»', async () => {
    const html = await item({ orderRef: '1042', rowRef: '2' })
    expect(html).toMatch(/سفارش <bdi class="bx-id">1042<\/bdi>(<!--.*?-->)*، ردیف <bdi class="bx-id">2<\/bdi>/)
    expect(html).not.toContain('·')
    expect(await item({ orderRef: '1042' })).not.toContain('ردیف')
  })
})
