// C1: the 404 and no-access pages carry their own copy, so they render with fixtures off (as in production,
// where fixtures are compiled out) instead of an endless skeleton. Rendered with Vue's server renderer: no DOM needed.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Component } from 'vue'

vi.stubGlobal('location', { search: '?fixture=off' })
vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener() {} }) })

let render: (page: Component, path: string) => Promise<string>
beforeAll(async () => {
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const { createMemoryHistory, createRouter, RouterView } = await import('vue-router')
  expect((await import('@/fixtures')).fixturesOn).toBe(false)
  render = async (page, path) => {
    const blank = { render: () => null }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'home', component: blank },
        { path: '/admin/queue', component: blank },
        { path: '/games', name: 'games', component: blank },
        { path: '/cart', name: 'cart', component: blank },
        { path: '/account/orders/:orderId', name: 'account-order', component: blank },
        { path: '/account/wallet', name: 'account-wallet', component: blank },
        { path: '/account/verification', name: 'account-verification', component: blank },
        { path: '/:rest(.*)*', component: page },
      ],
    })
    await router.push(path)
    await router.isReady()
    const app = createSSRApp({ render: () => h(RouterView) })
    app.use(router)
    return renderToString(app)
  }
})

describe('static pages with fixtures off (C1)', () => {
  it('404 shows its message and actions', async () => {
    const html = await render((await import('./store/NotFoundPage.vue')).default, '/no-such-page')
    expect(html).toContain('این صفحه پیدا نشد')
    expect(html).toContain('رفتن به خانه')
    expect(html).not.toContain('aria-busy')
  })

  it('no-access shows the blocked page and the way back', async () => {
    const html = await render((await import('./admin/NoAccessView.vue')).default, '/admin/rates')
    expect(html).toContain('به «نرخ و سود» دسترسی ندارید')
    expect(html).toContain('دسترسی هر نقش را مدیر فروشگاه')
    expect(html).toContain('رفتن به صف مشترک')
    expect(html).not.toContain('undefined')
    expect(html).not.toContain('aria-busy')
  })
})

describe('static pages with fixtures off (ST-02)', () => {
  it('contact shows its copy and the form', async () => {
    const html = await render((await import('./store/ContactPage.vue')).default, '/contact')
    expect(html).toContain('گفت‌وگوی آنلاین')
    expect(html).toContain('فرم پیام')
    expect(html).toContain('ارسال پیام')
    expect(html).not.toContain('aria-busy')
  })

  it.each([
    ['success', 'پرداخت تأیید شد'],
    ['failed', 'پرداخت انجام نشد'],
    ['unknown', 'در انتظار پاسخ درگاه'],
    ['canceled', 'پرداخت لغو شد'],
  ])('payment result %s has its static copy', async (status, title) => {
    const html = await render((await import('./store/PaymentResultPage.vue')).default, `/payment/result?status=${status}`)
    expect(html).toContain(title)
    expect(html).not.toContain('#1042')
    expect(html).not.toContain('aria-busy')
  })
})
