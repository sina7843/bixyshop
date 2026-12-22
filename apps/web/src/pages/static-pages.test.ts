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
    expect(html).toContain('رفتن به سفارش‌ها')
    expect(html).not.toContain('undefined')
    expect(html).not.toContain('aria-busy')
  })

  it.each([
    ['fulfillment_operator', 'رفتن به صف مشترک'],
    ['support_agent', 'رفتن به تیکت‌ها'],
    ['finance_admin', 'رفتن به کیف پول و تراکنش‌ها'],
  ] as const)('no-access offers %s a page the role can open (QA-27)', async (role, label) => {
    const { permissionsFor } = await import('@bixyshop/shared')
    const { setSession } = await import('@/lib/session')
    setSession({ id: '1', phone: '+989121234567', displayName: null, roles: [role], permissions: permissionsFor([role]), isStaff: true, mfaVerified: true, mfaEnrolled: true }, 'tok')
    try {
      expect(await render((await import('./admin/NoAccessView.vue')).default, '/admin/settings/staff')).toContain(label)
    } finally {
      setSession(null, null)
    }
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
    ['pending', 'پرداخت در انتظار تأیید'],
    ['unknown', 'در انتظار پاسخ درگاه'],
    ['canceled', 'پرداخت لغو شد'],
  ])('payment result %s has its static copy', async (status, title) => {
    const html = await render((await import('./store/PaymentResultPage.vue')).default, `/payment/result?status=${status}`)
    expect(html).toContain(title)
    expect(html).not.toContain('#1042')
    expect(html).not.toContain('aria-busy')
  })
})

describe('a real payment before the server answers', () => {
  it.each(['/payment/result', '/account/wallet/result'])('%s?payment= never starts as a success', async (path) => {
    const html = await render((await import('./store/PaymentResultPage.vue')).default, `${path}?payment=00000000-0000-4000-8000-000000000000`)
    expect(html).not.toContain('پرداخت تأیید شد')
    expect(html).not.toContain('کیف پول شارژ شد')
    expect(html).toContain('پاسخ بانک هنوز نرسیده است')
  })
})

describe('wallet top-up result with fixtures off (F-UI-09)', () => {
  it.each([
    ['success', 'کیف پول شارژ شد'],
    ['failed', 'شارژ انجام نشد'],
    ['pending', 'شارژ در انتظار تأیید'],
    ['unknown', 'نتیجه شارژ هنوز مشخص نیست'],
  ])('%s has its copy and the way back to the wallet', async (status, title) => {
    const html = await render((await import('./store/PaymentResultPage.vue')).default, `/account/wallet/result?status=${status}`)
    expect(html).toContain(title)
    expect(html).toContain('بازگشت به کیف پول')
    expect(html).not.toContain('پیگیری سفارش')
    expect(html).not.toContain('aria-busy')
  })
})

describe('screens without an API in this build (ST-01)', () => {
  it('a store screen is unavailable, with the way home', async () => {
    // Since BIXY-06 every store screen has a loader; PageState still carries the store variant for later screens.
    const { h } = await import('vue')
    const PageState = (await import('@/components/PageState.vue')).default
    const html = await render({ render: () => h(PageState, { state: 'unavailable' }) }, '/account/support')
    expect(html).toContain('این بخش هنوز آماده نیست')
    expect(html).toContain('به‌زودی فعال می‌شود.')
    expect(html).toContain('بازگشت به خانه')
    expect(html).not.toContain('aria-busy')
  })

  it('an admin screen is unavailable, with the way to the dashboard', async () => {
    // Discounts stay without an API after BIXY-03 (DECISIONS 2026-12-15); rates now load from the server.
    const html = await render((await import('./admin/DiscountsPage.vue')).default, '/admin/discounts')
    expect(html).toContain('این بخش هنوز آماده نیست')
    expect(html).toContain('داشبورد')
    expect(html).not.toContain('aria-busy')
  })
})

describe('PageState errors (QA-07)', () => {
  const page = async (e: unknown, path: string) => {
    const { h, provide, ref } = await import('vue')
    const { screenErrorKey } = await import('@/fixtures')
    const PageState = (await import('@/components/PageState.vue')).default
    return render({ setup: () => (provide(screenErrorKey, ref(e)), () => h(PageState, { state: 'error' })) }, path)
  }
  it('says «connection» only when no answer came', async () => {
    const { ApiError } = await import('@/lib/api')
    expect(await page(new Error('timeout'), '/games/x')).toContain('اتصال را بررسی کنید')
    expect(await page(new ApiError(0, 'NETWORK', ''), '/games/x')).toContain('اتصال را بررسی کنید')
    const missing = await page(new ApiError(404, 'NOT_FOUND', 'x'), '/account/support/999999')
    expect(missing).toContain('پیدا نشد')
    expect(missing).not.toContain('تلاش دوباره')
    const conflict = await page(new ApiError(409, 'NOT_PURCHASABLE', 'این بسته الان قابل خرید نیست.'), '/checkout/verify')
    expect(conflict).toContain('این بسته الان قابل خرید نیست.')
    expect(conflict).toContain('بازگشت به سبد')
  })
})

describe('useScreen loader states (ST-01)', () => {
  const tick = () => new Promise((r) => setTimeout(r))

  it('loading, then ready or empty', async () => {
    const { useScreen } = await import('@/fixtures')
    const ready = useScreen('x', { load: async () => [1], isEmpty: (d) => !d.length })
    expect(ready.state.value).toBe('loading')
    await tick()
    expect(ready.state.value).toBe('ready')
    expect(ready.data.value).toEqual([1])
    const empty = useScreen<number[]>('x', { load: async () => [], isEmpty: (d) => !d.length })
    await tick()
    expect(empty.state.value).toBe('empty')
  })

  it('a failed request is an error, and retry loads again', async () => {
    const { useScreen } = await import('@/fixtures')
    let calls = 0
    const s = useScreen('x', { load: async () => (++calls === 1 ? Promise.reject(new Error('500')) : 'ok') })
    await tick()
    expect(s.state.value).toBe('error')
    await s.retry()
    expect(s.state.value).toBe('ready')
    expect(calls).toBe(2)
  })

  it('no answer within 15 s is an error', async () => {
    vi.useFakeTimers()
    try {
      const { useScreen, SCREEN_TIMEOUT_MS } = await import('@/fixtures')
      const s = useScreen('x', { load: () => new Promise<never>(() => {}) })
      await vi.advanceTimersByTimeAsync(SCREEN_TIMEOUT_MS - 1)
      expect(s.state.value).toBe('loading')
      await vi.advanceTimersByTimeAsync(1)
      expect(s.state.value).toBe('error')
    } finally {
      vi.useRealTimers()
    }
  })
})
