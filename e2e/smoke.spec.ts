import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { generate } from 'otplib'
import { STAFF_PHONE } from './global-setup'
import { E2E_ENV } from './start-api.mjs'

async function inboxCode(page: Page, phone: string): Promise<string> {
  const r = await page.request.get(`/api/dev/sms-inbox?phone=${phone}`, { headers: { 'x-mock-inbox-pin': E2E_ENV.MOCK_INBOX_PIN } })
  expect(r.status()).toBe(200)
  const body: string = (await r.json()).message.body
  return body.match(/\b\d{5,6}\b/)![0]
}

async function otpLogin(page: Page, phone: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`)
  await page.getByLabel('شماره موبایل').fill(phone)
  await page.getByRole('button', { name: 'دریافت کد تأیید' }).click()
  await expect(page.getByRole('heading', { name: 'کد تأیید را وارد کنید' })).toBeVisible()
  const code = await inboxCode(page, phone)
  await page.getByRole('group', { name: 'کد تأیید' }).locator('input').first().pressSequentially(code)
  await page.getByRole('button', { name: 'ورود', exact: true }).click()
}

test('anonymous visitor browses home and a game page in Persian RTL', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa')
  await page.locator('a[href^="/games/"]').first().click()
  await expect(page).toHaveURL(/\/games\//)
  await expect(page.locator('h1').first()).toBeVisible()
  // anonymous panels fail closed
  await page.goto('/account/profile')
  await expect(page).toHaveURL(/\/login\?next=/)
  expect((await page.request.get('/api/admin/me')).status()).toBe(401)
})

test('mobile OTP «بازگشت» keeps next, so a login from the cart returns to the cart (C5)', async ({ page }) => {
  await page.goto(`/login?next=${encodeURIComponent('/cart')}`)
  await page.getByLabel('شماره موبایل').fill('09121234568')
  await page.getByRole('button', { name: 'دریافت کد تأیید' }).click()
  await expect(page.getByRole('heading', { name: 'کد تأیید را وارد کنید' })).toBeVisible()
  await page.getByRole('link', { name: 'بازگشت' }).click()
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)cart$/)
  // a second number from the phone step: the login ends on the cart
  await page.getByLabel('شماره موبایل').fill('09121234569')
  await page.getByRole('button', { name: 'دریافت کد تأیید' }).click()
  await expect(page.getByRole('heading', { name: 'کد تأیید را وارد کنید' })).toBeVisible()
  await page.getByRole('group', { name: 'کد تأیید' }).locator('input').first().pressSequentially(await inboxCode(page, '09121234569'))
  await page.getByRole('button', { name: 'ورود', exact: true }).click()
  await expect(page).toHaveURL(/\/cart$/)
})

test('customer logs in with the mock SMS code, edits profile, is refused admin APIs, logs out', async ({ page }) => {
  await otpLogin(page, '09121234567', '/account/profile')
  await expect(page).toHaveURL(/\/account\/profile$/)
  await page.getByLabel('نام و نام خانوادگی').fill('سارا Smith')
  await page.getByRole('button', { name: 'ذخیره تغییرات' }).click()
  await expect(page.getByText('تغییرات ذخیره شد.')).toBeVisible()
  const me = await (await page.request.get('/api/auth/me')).json()
  expect(me.user).toMatchObject({ phone: '+989121234567', displayName: 'سارا Smith', isStaff: false })

  for (const path of ['/api/admin/me', '/api/admin/users']) {
    const r = await page.request.get(path)
    expect(r.status(), path).toBe(403)
    expect((await r.json()).errorCode).toBe('FORBIDDEN')
  }
  await page.goto('/admin')
  await expect(page).not.toHaveURL(/\/admin/)

  // F-10: «مثل دستگاه» follows the device live and is still the choice after a reload; «تیره» sticks too.
  await page.goto('/account/profile')
  const html = page.locator('html')
  const pick = (label: string) => page.getByRole('radiogroup', { name: 'پوسته' }).getByRole('radio', { name: label })
  await expect(page).toHaveURL(/\/account\/profile$/)
  await expect(pick('مثل دستگاه')).toBeVisible()
  await page.emulateMedia({ colorScheme: 'light' })
  await pick('مثل دستگاه').click()
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(pick('مثل دستگاه')).toHaveAttribute('aria-checked', 'true')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(html).toHaveAttribute('data-theme', 'light')
  await pick('تیره').click()
  await page.reload()
  await expect(pick('تیره')).toHaveAttribute('aria-checked', 'true')
  await expect(html).toHaveAttribute('data-theme', 'dark') // device is light; the stored choice wins
  await pick('مثل دستگاه').click()

  // C11 + S-01: the store header follows the real session; the mobile «منو» offers «حساب من».
  await page.goto('/')
  await page.getByRole('button', { name: 'منو' }).click()
  await expect(page.getByRole('dialog', { name: 'منو' }).getByRole('link', { name: 'حساب من' })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.goto('/account/profile')
  await page.getByRole('button', { name: 'خروج از حساب' }).click()
  await expect.poll(async () => (await (await page.request.get('/api/auth/me')).json()).user).toBeNull()
  await page.goto('/account/profile')
  await expect(page).toHaveURL(/\/login\?next=/)
  await page.goto('/')
  await page.getByRole('button', { name: 'منو' }).click()
  await expect(page.getByRole('dialog', { name: 'منو' }).getByRole('link', { name: 'ورود یا ثبت‌نام' })).toBeVisible()
})

test('staff logs in, must enroll TOTP, then reaches the admin panel', async ({ page }) => {
  await otpLogin(page, STAFF_PHONE, '/admin')
  await expect(page).toHaveURL(/\/auth\/mfa/)
  expect((await page.request.get('/api/admin/me')).status()).toBe(403) // MFA_REQUIRED until TOTP passes

  await page.getByLabel('کد فعال‌سازی').fill(process.env.E2E_ENROLLMENT_CODE!)
  const requests: string[] = []
  page.on('request', (r) => requests.push(`${r.url()} ${r.postData() ?? ''}`))
  await page.getByRole('button', { name: 'فعال‌سازی ورود دومرحله‌ای' }).click()
  const secret = await page.getByLabel('کلید').inputValue()
  expect(secret).toMatch(/^[A-Z2-7]{16,}$/)
  // S-07: QR drawn in the page (inline SVG), key copy with a toast; the secret is never sent anywhere.
  const qr = page.getByRole('img', { name: 'کد QR ورود دومرحله‌ای' })
  await expect(qr.locator('svg')).toBeVisible()
  await qr.screenshot({ path: 'test-results/mfa-qr.png' })
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: 'کپی کلید' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'کلید کپی شد' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(secret)
  await page.getByRole('group', { name: 'کد ورود دومرحله‌ای' }).locator('input').first().pressSequentially(await generate({ secret }))
  await page.getByRole('button', { name: 'تأیید کد' }).click()

  await expect(page).toHaveURL(/\/admin\/?$/)
  await expect(page.getByRole('heading', { name: 'داشبورد' })).toBeVisible()
  expect(requests.filter((r) => r.includes(secret))).toEqual([])
  // S-08: the dev server shows sample data, and says so once per page.
  await expect(page.getByText('این صفحه داده‌ی نمونه نشان می‌دهد.')).toHaveCount(1)
  expect((await page.request.get('/api/admin/users')).status()).toBe(200)

  // S-05: the mobile «بیشتر» sheet ends with «خروج».
  await page.getByRole('button', { name: 'بیشتر' }).click()
  await expect(page.getByRole('dialog', { name: 'بیشتر' }).getByRole('button', { name: 'خروج' })).toBeVisible()
  await page.keyboard.press('Escape')

  // S-06: desktop sidebar user block (name, phone in Latin digits) and «خروج» → POST /api/auth/logout → /login.
  await page.setViewportSize({ width: 1280, height: 900 })
  const side = page.getByRole('complementary', { name: 'نوار کناری' })
  await expect(side.locator('bdi[dir=ltr]')).toHaveText('0912 000 0001')
  await expect(page.getByText('این صفحه داده‌ی نمونه نشان می‌دهد.')).toBeVisible()
  await page.screenshot({ path: 'test-results/admin-desktop-sample.png' })
  await side.getByRole('button', { name: 'خروج' }).click()
  await expect(page).toHaveURL(/\/login/)
  expect((await page.request.get('/api/admin/me')).status()).toBe(401)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login\?next=/)
})

for (const path of ['/', '/login']) {
  test(`accessibility: no serious axe violations on ${path}`, async ({ page }) => {
    await page.goto(path)
    await expect(page.locator('main').first()).toBeVisible()
    const { violations } = await new AxeBuilder({ page }).analyze()
    const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(bad.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([])
  })
}
