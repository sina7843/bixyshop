// DS-04 / DS-05: a disabled BuyBar or Button shows its reason as text, linked with aria-describedby.
import { describe, expect, it } from 'vitest'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import BuyBar from './BuyBar.vue'
import Button from './Button.vue'

const render = (c: unknown) => renderToString(createSSRApp({ render: () => c as never }))
const describedText = (html: string) => {
  const id = html.match(/aria-describedby="([^"]+)"/)?.[1]
  return id ? html.match(new RegExp(`id="${id}"[^>]*>([^<]+)<`))?.[1] : undefined
}

describe('disabled reasons', () => {
  it('BuyBar: visible reason only while disabled', async () => {
    const off = await render(h(BuyBar, { amount: 0, disabled: true, disabledReason: 'اول یک بسته انتخاب کنید.' }))
    expect(describedText(off)).toBe('اول یک بسته انتخاب کنید.')
    const on = await render(h(BuyBar, { amount: 1000, disabledReason: 'اول یک بسته انتخاب کنید.' }))
    expect(on).not.toContain('اول یک بسته')
  })
  it('Button: reason under the button, title kept, page class on the wrapper', async () => {
    const html = await render(h(Button, { disabled: true, disabledReason: 'بعد از تأیید احراز فعال می‌شود', class: 'x-page' }, () => 'پرداخت'))
    expect(describedText(html)).toBe('بعد از تأیید احراز فعال می‌شود')
    expect(html).toContain('title="بعد از تأیید احراز فعال می‌شود"')
    expect(html).toMatch(/<span class="bx-btn-wrap x-page"/)
    const enabled = await render(h(Button, { disabledReason: 'x' }, () => 'پرداخت'))
    expect(enabled).not.toContain('bx-btn__reason')
  })
})
