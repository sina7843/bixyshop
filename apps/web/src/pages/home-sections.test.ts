// C3: the home page renders no orphan section heading when a list is empty.
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', { search: '' })
vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener() {} }) })
vi.mock('@/fixtures', async () => {
  const { computed, ref } = await import('vue')
  const home = (await import('@/fixtures/screens/s4-home')).default
  const empty = { ...home, games: [], mobile: { ...home.mobile, offers: [], articles: [] } }
  return { fixturesOn: true, fixtureRole: null, useScreenData: () => computed(() => empty), useScreen: () => ({ data: ref(empty), state: ref('ready'), retry() {} }) }
})

describe('home sections (C3)', () => {
  it('drops the offers, best-seller and blog headings with empty lists', async () => {
    const { createSSRApp, h } = await import('vue')
    const { renderToString } = await import('vue/server-renderer')
    const { createMemoryHistory, createRouter, RouterView } = await import('vue-router')
    const HomePage = (await import('./store/HomePage.vue')).default
    const blank = { render: () => null }
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: HomePage }, { path: '/games', name: 'games', component: blank }, { path: '/blog', name: 'blog', component: blank }, { path: '/g/:gameSlug', name: 'game', component: blank }, { path: '/b/:articleSlug', name: 'article', component: blank }],
    })
    await router.push('/')
    await router.isReady()
    const html = await renderToString(createSSRApp({ render: () => h(RouterView) }).use(router))
    expect(html).toContain('دسته‌ها')
    expect(html).not.toContain('پیشنهاد ویژه')
    expect(html).not.toContain('از بلاگ')
    expect(html).not.toContain('پرفروش‌ها')
  })
})
