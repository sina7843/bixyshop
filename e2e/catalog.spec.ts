import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// BIXY-02 storefront on the real catalog API (?fixture=off, as in production): the fictional demo catalog that
// global-setup / scripts/e2e-stack.mjs seed (`db:seed:demo`). Demo items are browse-only.
async function expectAxeClean(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(bad.map((v) => `${page.url()} ${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([])
}

test('Persian RTL catalog: home, directory, category, game page with browse-only demo packages', async ({ page }) => {
  await page.goto('/?fixture=off')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.getByRole('heading', { name: 'دسته‌ها' })).toBeVisible()
  // The home list is short and earlier runs' E2E games pile up on the stack's database, so check a demo game that sorts first.
  await expect(page.getByRole('link', { name: /Demo Gift Card/ })).toBeVisible()
  await expectAxeClean(page)

  await page.getByRole('link', { name: /گیفت‌کارت/ }).first().click()
  await expect(page).toHaveURL(/\/games\?category=gift-cards/)
  await expect(page.getByRole('link', { name: /Demo Gift Card/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Nova Raiders/ })).toHaveCount(0)

  await page.goto('/games/nova-raiders-demo?fixture=off')
  await expect(page.getByRole('heading', { level: 1, name: 'Nova Raiders (demo)' })).toBeVisible()
  await expect(page).toHaveTitle(/Nova Raiders \(demo\)/)
  await expect(page.getByText('نمونه‌ی نمایشی، قابل خرید نیست')).toBeVisible()
  const pkgs = page.getByRole('radiogroup', { name: 'انتخاب بسته' }).getByRole('radio')
  await expect(pkgs).toHaveCount(3)
  for (const p of await pkgs.all()) {
    await expect(p).toBeDisabled()
    await expect(p).toContainText('فقط نمایشی')
  }
  await expect(page.getByRole('button', { name: 'افزودن به سبد' }).first()).toBeDisabled()
  await expectAxeClean(page)

  // Unknown or unpublished slug: the not-found state with a way out (QA-07), not a crash.
  await page.goto('/games/no-such-game?fixture=off')
  await expect(page.getByRole('heading', { name: 'پیدا نشد' })).toBeVisible()
})

test('server search folds Persian/Arabic letters and finds the demo games', async ({ page }) => {
  await page.goto('/search?fixture=off')
  const box = page.getByRole('searchbox', { name: 'جست‌وجوی بازی یا گیفت‌کارت' })
  await box.fill('نوا')
  await expect(page.getByRole('link', { name: /Nova Raiders \(demo\)/ })).toBeVisible()
  await box.fill('پيكسل') // Arabic yeh and kaf
  await expect(page.getByRole('link', { name: /Pixel Kingdoms \(demo\)/ })).toBeVisible()
  await box.fill('zzzz')
  await expect(page.getByText('چیزی پیدا نشد')).toBeVisible()
  const api = await page.request.get('/api/games?q=sky&pageSize=1')
  expect(await api.json()).toMatchObject({ total: 1, pageSize: 1, games: [{ slug: 'sky-racers-demo', isDemo: true }] })
})
