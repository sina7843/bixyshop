# BIXY-04 stage notes (from the QA fix pack 2026-12-12)

KYC and risk work that the fix pack found but did not build, so BIXY-04 picks it up.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `VerificationPage:submit (account)`
- `VerificationPage:approve`
- `VerificationPage:revise`
- `VerificationPage:reject`
- `CustomersPage:changeLevel`
- `LimitsLevelsPage:save`
- `LimitsLevelsPage:افزودن سطح`
- `LimitsLevelsPage:افزودن مدرک یا فیلد`
- `LegacyImportPage:runImport`
- `LegacyImportPage:downloadReport`
- `LegacyImportPage:pickFile`

## Customers list columns (S-10)

- `/admin/customers` without fixtures reads `GET /api/admin/users` (BIXY-01): name, phone (masked unless
  `canOnCustomer('fullPhone')`), status, sign-up date. The columns «احراز» (level), «کیف پول» and «مجموع خرید از سقف
  حساب» (near-cap) show «—» until BIXY-04 (level, cumulative cap) and BIXY-05 (wallet balance) serve them.
- `GET /api/admin/users` still needs the `settings` permission on the server, while the page is gated by
  `canOnCustomer('view')` (F-11). A colleague with `view` but not `settings` sees the error notice. The customers API of
  this stage should be gated by `canOnCustomer('view')` and replace the users endpoint for this page.

## Design decisions (phase E, owner-approved 2026-12-13)

- D5: the account cap is cumulative from sign-up and never goes down. The total counts every paid purchase since the account was created (no 6/12-month window, no reset); the limits screen shows «از ابتدای عضویت» as fixed text and the settings API has no window field. Checkout labels the line «خریدهای قبلی (از ابتدای عضویت)».
- D11: «درخواست اصلاح» and «رد درخواست» both need a reason (the page's «علت اصلاح یا رد» Select; reject asks it again in ConfirmDialog). `POST /admin/verifications/:id/reject { reason, message }` refuses a missing reason, like request-changes. Each request records the source of its result, shown as «نتیجه بررسی»: «سیستمی» (automatic provider), «دستی، {نام همکار}» (staff decision, with the staff name) or «خطای سرویس احراز» (the provider failed, so it went to manual review).
- D27: each verification level has a guide text («راهنمای این سطح», multiline, managed on the limits screen) that the customer sees on the verification step. Notices name the «سطح لازم» (the level the purchase needs), never «سطح بعد».
- D28: a manual legacy entry (`POST /admin/customers/import/manual { phone, name, level }`) is saved only after the admin confirms «ثبت سطح»; the level is required, and the history records it with the admin's name, like the file import.

## Client voice V-02: «احراز برای همه‌ی خریدها» (2026-10-17 brief)

The admin rule is on `/admin/settings/limits` (third card, sample off, «سطح لازم» = «سطح ۱»); the checkout reason
«برای خرید از بیکسی‌شاپ احراز سطح ۱ لازم است.» is the staging state `/checkout/verify?reason=all-purchases`.

- Setting: `verifyAllPurchases { enabled, level: 'l1' | 'l2' }` next to the two cap rules.
- The required level of a cart is the highest of: this rule's level (when the rule is on); the per-purchase cap
  trigger; the account cap trigger.
- The check runs before payment starts, as today. When this rule is the deciding one, the LevelCard reason is
  «برای خرید از بیکسی‌شاپ احراز سطح {n} لازم است.»
