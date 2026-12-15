// C4: a single-service game shows no service control; with no package selected no amount line is shown.
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', { search: '' })
vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener() {} }) })
vi.mock('@/fixtures', async () => {
  const { computed, ref } = await import('vue')
  const game = (await import('@/fixtures/screens/s2-game')).default
  const one = { ...game, services: ['یوسی'], selected: undefined }
  return { fixturesOn: true, fixtureRole: null, useScreenData: () => computed(() => one), useScreen: () => ({ data: ref(one), state: ref('ready'), retry() {} }) }
})

describe('game page steps (C4)', () => {
  it('hides the service step for one service and the amount line without a package', async () => {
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
    const html = await renderToString(createSSRApp({ render: () => h(RouterView) }).use(router))
    expect(html).not.toContain('نوع خدمت')
    expect(html).toContain('۱. بسته را انتخاب کنید')
    expect(html).toContain('۲. اطلاعات اکانت')
    expect(html).not.toContain('برای بسته')
  })
})
