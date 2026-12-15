// C7: an article without a cover renders no empty cover box.
import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', { search: '' })
vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener() {} }) })
vi.mock('@/fixtures', async () => {
  const { computed, ref } = await import('vue')
  const article = (await import('@/fixtures/screens/s4-article')).default
  return { fixturesOn: true, fixtureRole: null, useScreenData: () => computed(() => ({ ...article, image: '' })), useScreen: () => ({ data: ref(({ ...article, image: '' })), state: ref('ready'), retry() {} }) }
})

describe('article cover (C7)', () => {
  it('has no cover image without a cover', async () => {
    const { createSSRApp, h } = await import('vue')
    const { renderToString } = await import('vue/server-renderer')
    const { createMemoryHistory, createRouter, RouterView } = await import('vue-router')
    const ArticlePage = (await import('./store/ArticlePage.vue')).default
    const blank = { render: () => null }
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/blog/:articleSlug', name: 'article', component: ArticlePage }, { path: '/:r(.*)*', component: blank }] })
    for (const name of ['home', 'blog', 'game', 'games']) router.addRoute({ path: `/${name}/:x?`, name, component: blank })
    await router.push('/blog/sample-article')
    await router.isReady()
    const html = await renderToString(createSSRApp({ render: () => h(RouterView) }).use(router))
    expect(html).toContain('post__title')
    expect(html).not.toContain('post__image')
  })
})
