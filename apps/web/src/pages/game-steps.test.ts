// C4: a single-service game shows no service control; with no package selected no amount line is shown.
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', { search: '' })
vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener() {} }) })
vi.mock('@/fixtures', async () => {
  const { computed, ref } = await import('vue')
  const game = (await import('@/fixtures/screens/s2-game')).default
  const one = { ...game, services: ['یوسی'], selected: undefined }
  const data = () => (globalThis as { __game?: unknown }).__game ?? one
  return { fixturesOn: true, fixtureRole: null, useScreenData: () => computed(data), useScreen: () => ({ data: ref(data()), state: ref('ready'), retry() {} }) }
})

async function render() {
  const { createSSRApp, h } = await import('vue')
  const { renderToString } = await import('vue/server-renderer')
  const { createMemoryHistory, createRouter, RouterView } = await import('vue-router')
  const GamePage = (await import('./store/GamePage.vue')).default
  const blank = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/games/:gameSlug', component: GamePage }, { path: '/:r(.*)*', name: 'any', component: blank }] })
  router.addRoute({ path: '/', name: 'home', component: blank })
  router.addRoute({ path: '/games', name: 'games', component: blank })
  await router.push('/games/pubg-mobile')
  await router.isReady()
  return renderToString(createSSRApp({ render: () => h(RouterView) }).use(router))
}

describe('game page steps (C4)', () => {
  it('hides the service step for one service and the amount line without a package', async () => {
    const html = await render()
    expect(html).not.toContain('نوع خدمت')
    expect(html).toContain('۱. بسته را انتخاب کنید')
    expect(html).toContain('۲. اطلاعات اکانت')
    expect(html).not.toContain('برای بسته')
  })

  it('V-06: 4 services use a RadioGroup; 2 short ones keep the SegmentedControl', async () => {
    const game = (await import('@/fixtures/screens/s2-game')).default
    ;(globalThis as { __game?: unknown }).__game = { ...game, services: ['یوسی', 'رویال پس', 'اسکین', 'جعبه'] }
    let html = await render()
    expect(html).not.toContain('bx-seg')
    expect(html).toContain('role="radiogroup"')
    ;(globalThis as { __game?: unknown }).__game = game
    html = await render()
    expect(html).toContain('bx-seg')
  })

  it('V-06: the SEO text is in the DOM, collapsed behind «ادامه مطلب»; no text, no section', async () => {
    const game = (await import('@/fixtures/screens/s2-game')).default
    ;(globalThis as { __game?: unknown }).__game = game
    let html = await render()
    expect(html).toContain('id="gp-seo-h"')
    expect(html).toContain('ممکن است هر روز کمی فرق کند')
    expect(html).toContain('aria-controls="gp-seo-body" aria-expanded="false"')
    expect(html).toContain('ادامه مطلب')
    ;(globalThis as { __game?: unknown }).__game = { ...game, seo: [] }
    html = await render()
    expect(html).not.toContain('gp-seo')
    ;(globalThis as { __game?: unknown }).__game = undefined
  })
})
