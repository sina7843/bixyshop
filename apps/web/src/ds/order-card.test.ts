// DS-06: an explicit OrderCard status wins over the done/rows computation.
import { describe, expect, it } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import OrderCard from './OrderCard.vue'

const card = (props: Record<string, unknown>) => renderToString(createSSRApp({ render: () => h(OrderCard, { id: '1042', total: 1000, ...props }) }))

describe('OrderCard status', () => {
  it.each([
    ['unpaid', 'در انتظار پرداخت'],
    ['failed', 'پرداخت ناموفق'],
    ['refunded', 'برگشت وجه شد'],
    ['canceled', 'لغو شده'],
  ])('%s shows only %s', async (status, label) => {
    const html = await card({ status, done: 2, rows: 2 })
    expect(html).toContain(label)
    expect(html.match(/class="bx-chip /g)).toHaveLength(1)
    expect(html).not.toContain('ردیف انجام شده')
  })
  it('without status: payment + fulfilment from rows', async () => {
    const html = await card({ done: 1, rows: 2 })
    expect(html).toContain('پرداخت تأیید شده')
    expect(html).toContain('بخشی انجام شده')
  })
})
