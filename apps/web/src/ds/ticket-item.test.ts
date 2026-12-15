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
})
