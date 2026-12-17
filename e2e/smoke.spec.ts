import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { generate } from 'otplib'
import { STAFF_PHONE } from './global-setup'
import { E2E_ENV } from './start-api.mjs'

// Compose stack (T-01, scripts/e2e-stack.mjs) or the dev servers. The stack's database keeps OTP throttles between
// runs, so customer phones get a per-run middle part there; the dev target truncates its database instead.
const STACK = !!process.env.E2E_BASE_URL
const INBOX_PIN = process.env.E2E_INBOX_PIN ?? E2E_ENV.MOCK_INBOX_PIN
const RUN = STACK ? String(Date.now()).slice(-4) : '1234'
const phone = (end: string) => `0912${RUN}${end}`
const spaced = (p: string) => `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}`

// axe on every page the flows visit: serious or critical issues fail the test.
async function expectAxeClean(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  expect(bad.map((v) => `${page.url()} ${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([])
}

async function inboxCode(page: Page, phone: string): Promise<string> {
  const r = await page.request.get(`/api/dev/sms-inbox?phone=${phone}`, { headers: { 'x-mock-inbox-pin': INBOX_PIN } })
  expect(r.status()).toBe(200)
  const body: string = (await r.json()).message.body
  return body.match(/\b\d{5,6}\b/)![0]
}

// The staff TOTP key enrolled in the staff test, for later logins in this file (workers: 1, same module).
let staffSecret = ''
let staffOtpAt = 0

async function otpLogin(page: Page, phone: string, next: string, axe = false) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`)
  if (axe) await expectAxeClean(page)
  await page.getByLabel('شماره موبایل').fill(phone)
  await page.getByRole('button', { name: 'دریافت کد تأیید' }).click()
  await expect(page.getByRole('heading', { name: 'کد تأیید را وارد کنید' })).toBeVisible()
  if (axe) await expectAxeClean(page)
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
  await page.getByLabel('شماره موبایل').fill(phone('568'))
  await page.getByRole('button', { name: 'دریافت کد تأیید' }).click()
  await expect(page.getByRole('heading', { name: 'کد تأیید را وارد کنید' })).toBeVisible()
  await page.getByRole('link', { name: 'بازگشت' }).click()
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)cart$/)
  // a second number from the phone step: the login ends on the cart
  await page.getByLabel('شماره موبایل').fill(phone('569'))
  await page.getByRole('button', { name: 'دریافت کد تأیید' }).click()
  await expect(page.getByRole('heading', { name: 'کد تأیید را وارد کنید' })).toBeVisible()
  await page.getByRole('group', { name: 'کد تأیید' }).locator('input').first().pressSequentially(await inboxCode(page, phone('569')))
  await page.getByRole('button', { name: 'ورود', exact: true }).click()
  await expect(page).toHaveURL(/\/cart$/)
})

test('customer logs in with the mock SMS code, edits profile, is refused admin APIs, logs out', async ({ page }) => {
  const customer = phone('567')
  await otpLogin(page, customer, '/account/profile', true)
  await expect(page).toHaveURL(/\/account\/profile$/)
  await expectAxeClean(page)
  await page.getByLabel('نام و نام خانوادگی').fill('سارا Smith')
  await page.getByRole('button', { name: 'ذخیره تغییرات' }).click()
  await expect(page.getByText('تغییرات ذخیره شد.')).toBeVisible()
  const me = await (await page.request.get('/api/auth/me')).json()
  expect(me.user).toMatchObject({ phone: `+98${customer.slice(1)}`, displayName: 'سارا Smith', isStaff: false })

  for (const path of ['/api/admin/me', '/api/admin/users', '/api/admin/products', '/api/admin/suppliers']) {
    const r = await page.request.get(path)
    expect(r.status(), path).toBe(403)
    expect((await r.json()).errorCode).toBe('FORBIDDEN')
  }
  // T-01 flow 3: no admin panel for a customer; the guard sends them back to the store (no login loop).
  await page.goto('/admin')
  await expect(page).not.toHaveURL(/\/admin/)
  await expect(page.locator('main').first()).toBeVisible()
  await expectAxeClean(page)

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
  await expectAxeClean(page)
})

// BIXY-04 mock test codes (valid checksums): the 8th digit scripts the mock provider, d = 3 → unavailable.
// One identity backs at most one verified account and the stack's database keeps earlier runs, so the 9th digit
// varies with the run (`00000003<d>` + check digit; d = 1 was used by the BIXY-04 runs).
// ponytail: only 10 such codes exist; a long-lived stack DB eventually repeats one (then recreate the bixyqa volume).
const withCheck = (nine: string) => {
  const r = [...nine].reduce((s, d, i) => s + Number(d) * (10 - i), 0) % 11
  return nine + String(r < 2 ? r : 11 - r)
}
const KYC_UNAVAILABLE = STACK ? withCheck(`00000003${'023456789'[Number(RUN) % 9]}`) : '0000000310'
const KYC_CUSTOMER = phone('571')

test('BIXY-04: a customer asks for verification; the mock provider is down, so it waits for staff (fail closed)', async ({ page }) => {
  await otpLogin(page, KYC_CUSTOMER, '/account/profile')
  await expect(page).toHaveURL(/\/account\/profile$/)
  await page.goto('/account/verification?fixture=off')
  await expect(page.getByRole('heading', { name: /^ارتقا به/ })).toBeVisible()
  await expect(page.getByText('حالت آزمایشی: کد ملی واقعی وارد نکنید')).toBeVisible()
  await expectAxeClean(page)
  // Persian digits are accepted; consent is required.
  await page.getByLabel('کد ملی').fill(KYC_UNAVAILABLE.replace(/\d/g, (d) => String.fromCharCode(0x6f0 + Number(d))))
  await page.getByRole('button', { name: 'ارسال برای بررسی' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'برای ادامه، رضایت خود را تأیید کنید.' })).toBeVisible()
  await page.getByText('با بررسی هویت برای همین منظور موافقم.').click()
  await page.getByRole('button', { name: 'ارسال برای بررسی' }).click()
  await expect(page.getByText('در انتظار بررسی همکار').first()).toBeVisible()
  const s = await (await page.request.get('/api/kyc/status')).json()
  expect(s).toMatchObject({ level: 1, request: { status: 'manual_review', source: 'provider_error' } })
  expect(JSON.stringify(s)).not.toContain(KYC_UNAVAILABLE) // masked for the customer too
  await expectAxeClean(page)
  // A customer cannot reach the reviewer side.
  expect((await page.request.get('/api/admin/verifications')).status()).toBe(403)
})

// BIXY-05: the mock purchase path on the fictional `mock-arcade-test` game (seed-mock-sale: simulated approval for
// tests only). Mock gateway, nothing real is charged. The staff test below delivers the top-up row from the queue.
const BUYER = phone('581')
let topupOrder = 0
let ticketNo = 0
// BIXY-07: the finance colleague the staff test invites, and the refund the super admin asks for.
const FINANCE = phone('611')
let financeCode = ''
let refundToApprove = ''
let buyerOtpAt = 0

async function buyOne(page: Page, pkg: RegExp, fields: Record<string, string> = {}) {
  await page.goto('/games/mock-arcade-test?fixture=off')
  await page.getByRole('radio', { name: pkg }).click()
  for (const [label, v] of Object.entries(fields)) await page.getByLabel(label).fill(v)
  await page.getByRole('button', { name: 'افزودن به سبد' }).first().click()
  await expect(page).toHaveURL(/\/cart/)
  await expect(page.getByRole('heading', { name: 'سبد خرید' })).toBeVisible()
  await expect(page.getByText(/قیمت‌ها تا .* ثابت‌اند/).first()).toBeVisible()
  await expectAxeClean(page)
  await page.getByRole('button', { name: 'ادامه و پرداخت' }).last().click()
  await expect(page).toHaveURL(/\/payment\/gateway\?authority=MOCK/)
  await expect(page.getByRole('heading', { name: 'درگاه پرداخت آزمایشی' })).toBeVisible()
  await expectAxeClean(page)
  await page.getByRole('button', { name: 'پرداخت موفق' }).click()
  await expect(page).toHaveURL(/\/payment\/result\?payment=/)
  await expect(page.getByRole('heading', { name: 'پرداخت تأیید شد' })).toBeVisible()
  await expectAxeClean(page)
}

test('BIXY-05: a customer buys a code (shown once) and a player top-up through the mock gateway', async ({ page }) => {
  buyerOtpAt = Date.now()
  await otpLogin(page, BUYER, '/account/profile')
  await expect(page).toHaveURL(/\/account\/profile$/)
  // Code package: delivered automatically after the server verified the mock payment.
  await buyOne(page, /کد ۱۰ سکه/)
  await page.getByRole('link', { name: 'پیگیری سفارش' }).click()
  await expect(page.getByRole('heading', { name: /^سفارش/ })).toBeVisible()
  await page.getByRole('button', { name: /نمایش کد ردیف/ }).click()
  await expect(page.getByText(/^MOCK-[0-9A-F]{12}$/)).toBeVisible()
  await expect(page.getByText('این کد فقط همین یک بار نمایش داده می‌شود؛ آن را جای امنی نگه دارید.')).toBeVisible()
  await expectAxeClean(page)
  await page.goto(`${new URL(page.url()).pathname}?fixture=off`) // a fresh load: the server says the code was shown
  await expect(page.getByText(/کد این ردیف .* نمایش داده شد/)).toBeVisible()
  await expect(page.getByRole('button', { name: /نمایش کد ردیف/ })).toHaveCount(0)

  // Player top-up: paid, then it waits in the colleague queue.
  await buyOne(page, /شارژ ۶۰ سکه/, { 'آی‌دی بازی': '51234567' })
  const orders = (await (await page.request.get('/api/orders')).json()).orders as { number: number; status: string; lines: { label: string }[] }[]
  const t = orders.find((o) => o.lines[0]?.label === 'شارژ ۶۰ سکه')!
  expect(t.status).toBe('FULFILLMENT_PENDING')
  topupOrder = t.number
  await page.goto('/account/orders?fixture=off')
  await expect(page.getByText(`#${t.number}`).first()).toBeVisible()
  await expectAxeClean(page)
  // A customer cannot reach the fulfilment or refund side.
  expect((await page.request.get('/api/admin/queue')).status()).toBe(403)
  expect((await page.request.post(`/api/admin/orders/${t.number}/rows/1/refund`, { data: { reason: 'x' } })).status()).toBe(403)

  // BIXY-06: a ticket about that order and row (the C2 link of the order page); a ticket never needs live chat.
  await page.goto(`/account/support/new?fixture=off&order=${t.number}&row=1`)
  const nt = page.getByRole('dialog', { name: 'تیکت جدید' })
  await expect(nt).toBeVisible()
  await nt.getByLabel('پیام').fill('شارژ ردیف ۱ هنوز نرسیده است.')
  await expectAxeClean(page)
  await nt.getByRole('button', { name: 'فرستادن تیکت' }).click()
  await expect(page).toHaveURL(/\/account\/support\/\d+$/)
  await expect(page.getByText('شارژ ردیف ۱ هنوز نرسیده است.').last()).toBeVisible()
  await expect(page.getByText(`#${t.number}`).first()).toBeVisible()
  ticketNo = Number(/support\/(\d+)$/.exec(page.url())![1])
  await expectAxeClean(page)
  expect((await page.request.get('/api/admin/tickets')).status()).toBe(403)
})

test('BIXY-06: a guest sends the contact form; it becomes a ticket with a tracking number', async ({ page }) => {
  await page.goto('/contact?fixture=off')
  await page.getByLabel('موبایل یا ایمیل').fill(phone('591'))
  await page.getByRole('textbox', { name: 'پیام' }).fill('سؤال درباره خرید گیفت‌کارت')
  await page.getByRole('button', { name: 'ارسال پیام' }).click()
  await expect(page.getByRole('status').filter({ hasText: /شماره پیگیری/ })).toBeVisible()
  await expectAxeClean(page)
  // Without a configured live-chat provider, «شروع گفت‌وگو» leads to a form instead of failing.
  await page.getByRole('button', { name: 'شروع', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'گفت‌وگوی آنلاین الان در دسترس نیست' })).toBeVisible()
})

test('staff logs in, must enroll TOTP, then reaches the admin panel', async ({ page }) => {
  test.setTimeout(240_000)
  staffOtpAt = Date.now()
  await otpLogin(page, STAFF_PHONE, '/admin')
  await expect(page).toHaveURL(/\/auth\/mfa/)
  expect((await page.request.get('/api/admin/me')).status()).toBe(403) // MFA_REQUIRED until TOTP passes
  await expectAxeClean(page)

  await page.getByLabel('کد فعال‌سازی').fill(process.env.E2E_ENROLLMENT_CODE!)
  const requests: string[] = []
  page.on('request', (r) => requests.push(`${r.url()} ${r.postData() ?? ''}`))
  await page.getByRole('button', { name: 'فعال‌سازی ورود دومرحله‌ای' }).click()
  const secret = await page.getByLabel('کلید').inputValue()
  expect(secret).toMatch(/^[A-Z2-7]{16,}$/)
  staffSecret = secret
  // S-07: QR drawn in the page (inline SVG), key copy with a toast; the secret is never sent anywhere.
  const qr = page.getByRole('img', { name: 'کد QR ورود دومرحله‌ای' })
  await expect(qr.locator('svg')).toBeVisible()
  await qr.screenshot({ path: 'test-results/mfa-qr.png' })
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await expectAxeClean(page)
  await page.getByRole('button', { name: 'کپی کلید' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'کلید کپی شد' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(secret)
  await page.getByRole('group', { name: 'کد ورود دومرحله‌ای' }).locator('input').first().pressSequentially(await generate({ secret }))
  await page.getByRole('button', { name: 'تأیید کد' }).click()

  await expect(page).toHaveURL(/\/admin\/?$/)
  await expect(page.getByRole('heading', { name: 'داشبورد' })).toBeVisible()
  await expectAxeClean(page)
  expect(requests.filter((r) => r.includes(secret))).toEqual([])
  // S-08: the dev server shows sample data, and says so once per page.
  await expect(page.getByText('این صفحه داده‌ی نمونه نشان می‌دهد.')).toHaveCount(1)
  expect((await page.request.get('/api/admin/users')).status()).toBe(200)

  // BIXY-02: the catalog manager flow on the real API: new game, new package, and the listing gate refuses
  // to sell it without an approved supplier / publisher / payment review.
  const gameName = `E2E Arena ${RUN}${String(Date.now()).slice(-3)}`
  await page.goto('/admin/products?fixture=off')
  await page.getByRole('button', { name: 'بازی یا خدمت جدید' }).first().click()
  const form = page.getByRole('dialog', { name: 'بازی یا خدمت جدید' })
  await form.getByLabel('نام فارسی').fill('آرنای آزمایشی')
  await form.getByLabel('نام لاتین').fill(gameName)
  await form.getByRole('button', { name: /^دسته/ }).click()
  await page.getByRole('option', { name: 'بازی موبایل' }).click()
  await form.getByLabel('واحد ارز بازی').fill('سکه')
  await expectAxeClean(page)
  await form.getByRole('button', { name: 'ساخت' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'بازی ساخته شد.' })).toBeVisible()
  await expect(page.getByText(gameName).first()).toBeVisible()
  await page.getByRole('button', { name: 'افزودن', exact: true }).first().click()
  await expect(page.getByRole('heading', { name: new RegExp(`بسته تازه، ${gameName}`) })).toBeVisible()
  await page.getByLabel('مقدار').fill('100')
  await page.getByRole('radio', { name: 'ثابت' }).click()
  await page.getByLabel('قیمت فروش (تومان)').fill('125000')
  await page.getByRole('button', { name: 'ذخیره بسته' }).click()
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(`100.*${gameName}`) })).toBeVisible()
  await expect(page.getByText('بررسی تأمین‌کننده، ناشر و درگاه تأیید نشده است.')).toBeVisible()
  await expectAxeClean(page)
  await page.getByRole('switch', { name: /ثبت برای فروش/ }).click()
  await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: 'تا تأیید کامل تأمین‌کننده، ناشر و درگاه پرداخت قابل فروش نیست' })).toBeVisible()
  await expect(page.getByRole('switch', { name: /ثبت برای فروش/ })).not.toBeChecked()
  const slug = gameName.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  expect((await (await page.request.get(`/api/games/${slug}`)).json()).game.packages).toEqual([]) // unapproved: not in the store

  // BIXY-03: a named dollar, a «از دلار» package priced by the server, a rate change with the server preview,
  // then the package's pricing page with its price history. Amounts are toman on screen, IRR on the wire.
  const dollarName = `دلار آزمون ${RUN}${String(Date.now()).slice(-3)}`
  await page.goto('/admin/rates?fixture=off')
  await page.getByRole('button', { name: 'دلار تازه' }).click()
  const nd = page.getByRole('dialog', { name: 'دلار تازه' })
  await nd.getByLabel('نام دلار').fill(dollarName)
  await nd.getByLabel('نرخ امروز (تومان)').fill('90000')
  await nd.getByRole('button', { name: 'ساخت دلار' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'دلار تازه ساخته شد.' })).toBeVisible()
  const card = page.getByRole('region', { name: dollarName })
  await expect(card).toContainText('۹۰٬۰۰۰')
  await expectAxeClean(page)

  const gid = ((await (await page.request.get('/api/admin/products')).json()).games as { id: string; nameEn: string }[]).find((g) => g.nameEn === gameName)!.id
  await page.goto(`/admin/products/${gid}/packages/new?fixture=off`)
  await page.getByLabel('مقدار').fill('325')
  await page.getByLabel('قیمت دلاری').fill('4.99')
  await page.getByRole('button', { name: /^دلار/ }).click()
  await page.getByRole('option', { name: dollarName }).click()
  await page.getByLabel('درصد سود').fill('8')
  await page.getByLabel('سود ثابت (تومان)').fill('5000')
  // V-01: 4.99 × 90,000 × 1.08 + 5,000 = 490,028 toman, from the server's engine.
  await expect(page.getByText('قیمت فروش امروز: ۴۹۰٬۰۲۸ تومان')).toBeVisible()
  await page.getByRole('button', { name: 'ذخیره بسته' }).click()
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(`325.*${gameName}`) })).toBeVisible()
  await expect(page.getByText('۴۹۰٬۰۲۸ تومان')).toBeVisible()
  const pid = /packages\/([0-9a-f-]{36})/.exec(page.url())![1]

  await page.goto('/admin/rates?fixture=off')
  await card.getByRole('button', { name: 'ویرایش نرخ' }).click()
  const ed = page.getByRole('dialog', { name: `ویرایش نرخ ${dollarName}` })
  await ed.getByLabel('نرخ امروز (تومان)').fill('92000')
  await expect(ed.getByText(/۱ بسته قیمت تازه می‌گیرد/)).toBeVisible()
  await expectAxeClean(page)
  await ed.getByRole('button', { name: 'ذخیره نرخ' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'نرخ منتشر شد؛ قیمت ۱ بسته عوض شد.' })).toBeVisible()
  await expect(card).toContainText('۹۲٬۰۰۰')

  // 4.99 × 92,000 × 1.08 + 5,000 = 500,806.4 → a whole toman, 500,806.
  await page.goto(`/admin/pricing/packages/${pid}?fixture=off`)
  await expect(page.getByRole('heading', { name: 'قیمت فعلی' })).toBeVisible()
  await expect(page.getByText('۵۰۰٬۸۰۶ تومان').first()).toBeVisible()
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(3) // header + two price rows
  await page.getByLabel('درصد سود روی هزینه (٪)').fill('10')
  await page.getByRole('button', { name: 'شبیه‌سازی' }).click()
  await expect(page.getByText('قیمت با این قاعده: ۵۰۹٬۹۸۸ تومان')).toBeVisible()
  await expectAxeClean(page)

  // BIXY-04: the owner's cap becomes a policy version, the simulator explains it, and the reviewer resolves the
  // request that the unavailable mock provider sent to the staffed queue. Amounts are test values, not law.
  await page.goto('/admin/settings/limits?fixture=off')
  await expect(page.getByRole('heading', { name: 'سقف‌ها و سطح احراز' })).toBeVisible()
  const capCard = page.getByRole('region', { name: 'سقف یک خرید' })
  const capOn = capCard.getByRole('switch', { name: 'فعال بودن سقف یک خرید' })
  if (!(await capOn.isChecked())) await capOn.click() // the stack's database keeps earlier runs' policy
  await capCard.getByLabel('سقف یک خرید، احرازنشده، تومان').fill('5000000')
  await expectAxeClean(page)
  await page.getByRole('button', { name: 'ذخیره تنظیمات' }).last().click()
  await expect(page.getByRole('status').filter({ hasText: 'تنظیمات ذخیره شد' })).toBeVisible()

  await page.goto('/admin/settings/kyc-rules?fixture=off')
  await expect(page.getByRole('heading', { name: 'قانون‌های احراز و آزمایش سیاست' })).toBeVisible()
  await page.getByLabel('قیمت یک قلم (تومان)').fill('6000000')
  await page.getByRole('button', { name: 'آزمایش', exact: true }).click()
  const verdict = page.getByRole('status').filter({ hasText: 'سطح لازم' })
  await expect(verdict).toContainText('احراز لازم است')
  await expect(verdict).toContainText('جمع سبد: ۶٬۰۰۰٬۰۰۰ تومان، آستانه ۵٬۰۰۰٬۰۰۰ تومان، برقرار')
  await expectAxeClean(page)

  const queue = (await (await page.request.get('/api/admin/verifications?tab=open')).json()).items as { id: string; phone: string }[]
  const mine = queue.find((i) => i.phone === KYC_CUSTOMER)!
  expect(mine, 'the customer test ran first').toBeTruthy()
  await page.goto(`/admin/verification?fixture=off&request=${mine.id}`)
  await expect(page.getByText('خطای سرویس احراز')).toBeVisible() // D11 «نتیجه بررسی»
  await expect(page.getByText(KYC_UNAVAILABLE)).toBeVisible() // the reviewer sees the full code while open
  await expectAxeClean(page)
  await page.getByRole('button', { name: /^تأیید / }).click()
  await expect(page.getByRole('status').filter({ hasText: 'تأییدشده' })).toBeVisible()
  const done = (await (await page.request.get(`/api/admin/verifications/${mine.id}`)).json()).request
  expect(done).toMatchObject({ status: 'approved', source: 'manual', nationalCode: null, currentLevel: 2 })

  // BIXY-05: the paid top-up row waits in the shared queue; staff take it and record the delivery.
  expect(topupOrder, 'the BIXY-05 customer test ran first').toBeGreaterThan(0)
  await page.goto('/admin/queue?fixture=off')
  await expect(page.getByRole('heading', { name: 'صف مشترک' })).toBeVisible()
  const qcard = page.locator('article.bx-queue').filter({ hasText: `#${topupOrder}` })
  await expectAxeClean(page)
  await qcard.getByRole('button', { name: 'برداشتن' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'ردیف برداشته شد' })).toBeVisible()
  await page.goto(`/admin/orders/${topupOrder}?fixture=off`)
  await expect(page.getByRole('heading', { name: new RegExp(`سفارش.*${topupOrder}`) })).toBeVisible()
  await expect(page.getByText('51234567')).toBeVisible() // fulfilment identifiers for `fulfil`
  await expectAxeClean(page)
  await page.getByRole('button', { name: /ثبت انجام ردیف/ }).first().click()
  await expect(page.getByRole('status').filter({ hasText: 'انجام ردیف ثبت شد' })).toBeVisible()
  expect((await (await page.request.get(`/api/admin/orders/${topupOrder}`)).json()).order.status).toBe('DELIVERED')
  await page.goto('/admin/orders?fixture=off')
  await expect(page.getByText(`#${topupOrder}`).first()).toBeVisible()
  await page.goto('/admin/wallet?fixture=off')
  await expect(page.getByRole('heading').first()).toBeVisible()
  await expectAxeClean(page)

  // BIXY-06: the customer's order-linked ticket waits in the support queue; staff answer it.
  expect(ticketNo, 'the BIXY-05 customer test opened a ticket').toBeGreaterThan(0)
  await page.goto(`/admin/tickets?fixture=off&ticket=${ticketNo}`)
  await expect(page.getByText('شارژ ردیف ۱ هنوز نرسیده است.').first()).toBeVisible()
  await expect(page.getByText(`#${topupOrder}`).first()).toBeVisible()
  await expectAxeClean(page)
  await page.getByRole('textbox', { name: 'پاسخ به مشتری' }).fill('سلام، ردیف شما انجام شد؛ وضعیتش را در جزئیات سفارش ببینید.')
  await page.getByRole('button', { name: 'ارسال پاسخ' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'پاسخ فرستاده شد.' })).toBeVisible()
  const tk = (await (await page.request.get(`/api/admin/tickets/${ticketNo}`)).json()).ticket
  expect(tk.status).toBe('WAITING_FOR_CUSTOMER')

  // BIXY-07: the role-filtered overview on the API (super admin sees every section, toman on screen).
  await page.goto('/admin?fixture=off')
  await expect(page.getByRole('heading', { name: 'داشبورد' })).toBeVisible()
  await expect(page.getByText('فروش (تومان)').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'سود ناخالص مورد انتظار' })).toBeVisible()
  await expect(page.getByText('این صفحه داده‌ی نمونه نشان می‌دهد.')).toHaveCount(0)
  await expectAxeClean(page)
  const origin = new URL(page.url()).origin
  const csrf = async (p: Page) => ({ origin, 'x-csrf-token': (await (await p.request.get('/api/auth/me')).json()).csrfToken as string })
  const csv = await page.request.get('/api/admin/reports/margin?group=package&range=month&format=csv')
  expect(csv.status()).toBe(200)
  expect(await csv.text()).not.toMatch(/MOCK-[0-9A-F]{12}/) // aggregates only: never a code value

  // Refund simulation, part 1: this super admin asks for a refund of the delivered top-up row; nobody approves their own.
  const asked = await page.request.post(`/api/admin/orders/${topupOrder}/rows/1/refund`, { headers: await csrf(page), data: { reason: 'آزمون برگشت وجه' } })
  expect(asked.status(), await asked.text()).toBe(201)
  const refundId = (await asked.json()).refund.id as string
  const own = await page.request.post(`/api/admin/refunds/${refundId}/approve`, { headers: await csrf(page), data: {} })
  expect((await own.json()).errorCode).toBe('SEPARATION_OF_DUTIES')

  // F-UI-01: invite a finance colleague; the one-time enrollment code is shown to the inviting admin only.
  await page.goto('/admin/settings/staff?fixture=off')
  await expect(page.getByRole('heading', { name: 'همکاران و دسترسی' })).toBeVisible()
  await expectAxeClean(page)
  await page.getByRole('button', { name: 'دعوت', exact: true }).click()
  const inv = page.getByRole('dialog', { name: 'دعوت همکار' })
  await inv.getByLabel('شماره موبایل').fill(FINANCE)
  await inv.getByLabel('نام').fill('همکار مالی آزمایشی')
  await inv.getByRole('button', { name: /^نقش/ }).click()
  await page.getByRole('option', { name: 'مالی', exact: true }).click()
  await inv.getByRole('button', { name: 'فرستادن دعوت' }).click()
  const codeDialog = page.getByRole('dialog', { name: /کد فعال‌سازی ورود دومرحله‌ای/ })
  await expect(codeDialog).toBeVisible()
  financeCode = await codeDialog.getByLabel('کد فعال‌سازی', { exact: true }).inputValue()
  expect(financeCode.length).toBeGreaterThan(8)
  await expectAxeClean(page)
  await page.keyboard.press('Escape')
  refundToApprove = refundId
  await page.goto('/admin')

  // S-05: the mobile «بیشتر» sheet ends with «خروج».
  await page.getByRole('button', { name: 'بیشتر' }).click()
  await expect(page.getByRole('dialog', { name: 'بیشتر' }).getByRole('button', { name: 'خروج' })).toBeVisible()
  await page.keyboard.press('Escape')

  // S-06: desktop sidebar user block (name, phone in Latin digits) and «خروج» → POST /api/auth/logout → /login.
  await page.setViewportSize({ width: 1280, height: 900 })
  const side = page.getByRole('complementary', { name: 'نوار کناری' })
  await expect(side.locator('bdi[dir=ltr]')).toHaveText(spaced(STAFF_PHONE))
  await expect(page.getByText('این صفحه داده‌ی نمونه نشان می‌دهد.')).toBeVisible()
  await page.screenshot({ path: 'test-results/admin-desktop-sample.png' })
  await side.getByRole('button', { name: 'خروج' }).click()
  await expect(page).toHaveURL(/\/login/)
  await expectAxeClean(page)
  expect((await page.request.get('/api/admin/me')).status()).toBe(401)
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/login\?next=/)
})

// BIXY-07: the invited finance colleague needs TOTP before any admin API, sees only the finance sections, cannot
// manage staff, and approves the super admin's refund request (separation of duties) into the customer's wallet.
test('BIXY-07: an invited finance colleague enrolls TOTP and approves the refund another colleague asked for', async ({ page }) => {
  test.setTimeout(150_000)
  expect(financeCode, 'the staff test invited the colleague').not.toBe('')
  await otpLogin(page, FINANCE, '/admin')
  await expect(page).toHaveURL(/\/auth\/mfa/)
  expect((await page.request.get('/api/admin/dashboard')).status()).toBe(403) // MFA_REQUIRED before TOTP
  await page.getByLabel('کد فعال‌سازی').fill(financeCode)
  await page.getByRole('button', { name: 'فعال‌سازی ورود دومرحله‌ای' }).click()
  const secret = await page.getByLabel('کلید').inputValue()
  await page.getByRole('group', { name: 'کد ورود دومرحله‌ای' }).locator('input').first().pressSequentially(await generate({ secret }))
  await page.getByRole('button', { name: 'تأیید کد' }).click()
  await expect(page).toHaveURL(/^[^?]*\/admin\/?$/) // anchored: /auth/mfa?next=/admin must not match
  await expect(page.getByRole('heading', { name: 'داشبورد' })).toBeVisible()

  // Role boundaries on the server: finance sees money, not tickets or staff management.
  const dash = await (await page.request.get('/api/admin/dashboard')).json()
  expect(dash).toHaveProperty('sales')
  expect(dash).not.toHaveProperty('tickets')
  expect((await page.request.get('/api/admin/staff')).status()).toBe(403)
  expect((await page.request.get('/api/admin/launch-gate')).status()).toBe(403)
  expect((await page.request.get('/api/admin/tickets')).status()).toBe(403)

  await page.goto('/admin/wallet?fixture=off')
  await expect(page.getByRole('heading', { name: 'برگشت وجه منتظر تأیید' })).toBeVisible()
  await page.getByRole('button', { name: 'تأیید برگشت وجه' }).first().click()
  await page.getByRole('dialog', { name: 'تأیید برگشت وجه؟' }).getByRole('button', { name: 'تأیید', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'برگشت وجه تأیید شد و به کیف پول مشتری رفت' })).toBeVisible()
  await expectAxeClean(page)
  const decided = (await (await page.request.get('/api/admin/refunds?status=decided')).json()).refunds as { id: string; status: string }[]
  expect(decided.find((r) => r.id === refundToApprove)?.status).toBe('approved')
  const tx = (await (await page.request.get('/api/admin/wallet/transactions')).json()).transactions as { kind: string; amountIrr: string }[]
  expect(tx.some((t) => t.kind === 'refund' && BigInt(t.amountIrr) > 0n)).toBe(true)
  expect((await (await page.request.get(`/api/admin/orders/${topupOrder}`)).json()).order.lines[0].status).toBe('refunded')
})

// BIXY-07 (PRD §12, §18.8): a slow link with every non-BixyShop host unreachable (controlled simulation of reduced
// international connectivity). Real devices on Iranian networks are a separate manual test.
test('BIXY-07: store and login work on a slow link with international hosts blocked (simulation)', async ({ page }) => {
  test.setTimeout(120_000)
  const base = new URL(process.env.E2E_BASE_URL ?? 'http://localhost:5180')
  const blocked: string[] = []
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.hostname !== base.hostname) {
      blocked.push(u.hostname)
      return route.abort('internetdisconnected')
    }
    return route.continue()
  })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (200 * 1024) / 8 })
  await page.goto('/?fixture=off')
  await expect(page.locator('main h1, main h2').first()).toBeVisible({ timeout: 45_000 })
  await page.goto('/games/mock-arcade-test?fixture=off')
  await expect(page.getByRole('radio', { name: /کد ۱۰ سکه/ })).toBeVisible({ timeout: 45_000 })
  await page.goto('/login')
  await expect(page.getByLabel('شماره موبایل')).toBeVisible({ timeout: 45_000 })
  expect(blocked, 'no critical path needs an overseas host').toEqual([])
})

test('BIXY-06: after signing in again the customer finds the staff reply on the ticket', async ({ page }) => {
  test.setTimeout(150_000)
  expect(ticketNo, 'the BIXY-05 customer test opened a ticket').toBeGreaterThan(0)
  await page.waitForTimeout(Math.max(0, buyerOtpAt + 62_000 - Date.now())) // OTP resend cooldown of the buyer's phone
  await otpLogin(page, BUYER, '/account/support')
  await expect(page).toHaveURL(/\/account\/support$/) // anchored: /login?next=/account/support must not match
  await page.goto('/account/support?fixture=off')
  await expect(page.getByRole('link', { name: /شارژ ردیف ۱ هنوز نرسیده است/ })).toBeVisible()
  await expectAxeClean(page)
  await page.goto(`/account/support/${ticketNo}?fixture=off`)
  await expect(page.getByText('سلام، ردیف شما انجام شد؛ وضعیتش را در جزئیات سفارش ببینید.')).toBeVisible()
  await expect(page.getByText('منتظر پاسخ شما').first()).toBeVisible()
  await expectAxeClean(page)
})

// ST-01/ST-02: with ?fixture=off (as in production) no designed route keeps a skeleton: each one shows content,
// «این بخش هنوز آماده نیست», an empty state or an error, within the 15 s request timeout.
test('every designed route settles with ?fixture=off (ST-01)', async ({ browser }) => {
  test.setTimeout(600_000)
  const routes = JSON.parse(readFileSync('bixyshop-design-handoff/bixy-design/qa/routes.json', 'utf8')) as Record<string, unknown>
  const paths = [...new Set(Object.values(routes).filter((v): v is string => typeof v === 'string'))]
  const who = (p: string) => (p.startsWith('/admin') ? 'staff' : p.startsWith('/account') ? 'customer' : 'anon')
  expect(staffSecret, 'runs after the staff test').not.toBe('')

  const stuck: string[] = []
  for (const role of ['anon', 'customer', 'staff'] as const) {
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5180', locale: 'fa-IR' })
    const page = await ctx.newPage()
    if (role === 'customer') {
      await otpLogin(page, phone('599'), '/account/profile')
      await expect(page).toHaveURL(/\/account\/profile$/)
    }
    if (role === 'staff') {
      await page.waitForTimeout(Math.max(0, staffOtpAt + 62_000 - Date.now())) // OTP resend cooldown of the staff phone
      await otpLogin(page, STAFF_PHONE, '/admin')
      await expect(page).toHaveURL(/\/auth\/mfa/)
      // a fresh 30 s window: the staff test already used this one's code (replay protection)
      await page.waitForTimeout((31 - (Math.floor(Date.now() / 1000) % 30)) * 1000)
      await page.getByRole('group', { name: 'کد ورود دومرحله‌ای' }).locator('input').first().pressSequentially(await generate({ secret: staffSecret }))
      await page.getByRole('button', { name: 'تأیید کد' }).click()
      await expect(page.getByRole('heading', { name: 'داشبورد' }), await page.locator('main').innerText()).toBeVisible()
    }
    // One full load with ?fixture=off (read once at start-up), then in-app navigation: a full reload per route
    // makes the dev server send every module again, which low-RAM machines fail (ERR_INSUFFICIENT_RESOURCES).
    await page.goto(role === 'staff' ? '/admin?fixture=off' : '/contact?fixture=off')
    for (const path of paths.filter((p) => who(p) === role)) {
      // via /404, so two routes of the same page (e.g. /login, /login?step=otp) still mount a new <main>
      for (const to of path === '/404' ? [path] : ['/404', path]) {
        await page.evaluate((url) => {
          document.querySelectorAll('main').forEach((m) => m.setAttribute('data-left', ''))
          history.pushState({}, '', url)
          dispatchEvent(new PopStateEvent('popstate'))
        }, to)
        await expect(page.locator('main:not([data-left])').first(), `${to} (now ${page.url()})`).toBeVisible({ timeout: 30_000 })
      }
      try {
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 20_000 })
        await expect(page.locator('h1').first()).toBeAttached()
      } catch {
        stuck.push(path)
      }
    }
    await ctx.close()
  }
  expect(stuck).toEqual([])
})

// ST-04: the designer's review modes. Both sign the sample customer in, like ?fixture=design.
test('?fixture=empty and ?fixture=error show the states, and «تلاش دوباره» loads again (ST-04)', async ({ page }) => {
  await page.goto('/account/orders?fixture=empty')
  await expect(page.getByRole('heading', { name: 'هنوز سفارشی ثبت نکرده‌اید' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'دیدن بازی‌ها' })).toHaveAttribute('href', '/games')

  await page.goto('/account/orders?fixture=error')
  await expect(page.getByRole('heading', { name: 'بارگذاری نشد' })).toBeVisible()
  await expect(page.getByText('اتصال را بررسی کنید و دوباره امتحان کنید.')).toBeVisible()
  await page.getByRole('button', { name: 'تلاش دوباره' }).click()
  await expect(page.getByRole('heading', { name: 'سفارش‌ها' })).toBeVisible()
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
})

// T-01 flow 4 (C1): an unknown URL shows the 404 content without fixtures, as in production (nginx SPA fallback).
test('an unknown URL shows the 404 content with ?fixture=off', async ({ page }) => {
  await page.goto('/no-such-page/e2e?fixture=off')
  await expect(page.getByRole('heading', { level: 1, name: 'صفحه پیدا نشد' })).toBeAttached()
  await expect(page.getByText('این صفحه پیدا نشد', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'رفتن به خانه' })).toHaveAttribute('href', '/')
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
  await expectAxeClean(page)
})

// T-01 flow 5 (S-01, S-02): mobile «منو» sheet and the search sheet.
test('mobile menu and search open, work and close', async ({ page }) => {
  await page.goto('/')
  await expectAxeClean(page)
  const menuButton = page.getByRole('button', { name: 'منو' })
  await menuButton.click()
  const menu = page.getByRole('dialog', { name: 'منو' })
  await expect(menu.getByRole('link', { name: 'ورود یا ثبت‌نام' })).toBeVisible()
  await expectAxeClean(page)
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(menuButton).toBeFocused()

  await page.getByRole('button', { name: 'جست‌وجو' }).first().click()
  const sheet = page.getByRole('dialog', { name: 'جست‌وجو' })
  const search = sheet.getByRole('searchbox', { name: 'جست‌وجوی بازی یا گیفت‌کارت' })
  await expect(search).toBeFocused()
  await search.fill('pubg')
  const hit = sheet.getByRole('link', { name: /PUBG Mobile/ }).first()
  await expect(hit).toBeVisible()
  await expectAxeClean(page)
  await search.fill('zzzz')
  await expect(sheet.getByText('چیزی پیدا نشد')).toBeVisible()
  await search.fill('pubg')
  await hit.click()
  await expect(page).toHaveURL(/\/games\/pubg-mobile/)
  await expect(page.locator('h1').first()).toBeVisible()
  await expectAxeClean(page)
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
