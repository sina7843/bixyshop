# BIXY-04 stage notes (from the QA fix pack 2026-12-12)

KYC and risk work that the fix pack found but did not build, so BIXY-04 picks it up.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `VerificationPage:submit (account)`
- `VerificationPage:approve`
- `VerificationPage:revise` (F-UI-13 reason sheet «درخواست اصلاح مدارک» → «فرستادن درخواست اصلاح»)
- `VerificationPage:reject`
- `CustomersPage:changeLevel`
- `LimitsLevelsPage:save`
- `LimitsLevelsPage:ساخت سطح` (F-UI-04 level form)
- `LimitsLevelsPage:افزودن مدرک` (F-UI-04 document form)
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

## Client voice V-03: automatic verification through a provider (2026-10-17 brief)

The UI labels are set (`/admin/settings/limits`: «روش بررسی» «سرویس خودکار» / «بررسی دستی همکار», sample level 1 auto,
level 2 manual; customer step note «بررسی خودکار یا به‌دست همکار»). This stage builds:

- A `VerificationProvider` adapter. First candidate: Zohal (زحل), the client's choice. Alternatives: Finnotech and
  api.ir (`Requirements.md` §5.4; the order differs from the PRD: PRD-01, see `README.md` → "Client voice overrides").
- «شماره موبایل به نام خود مشتری» is checked automatically (Shahkar, «بررسی خودکار (شاهکار)») through the same adapter.
- An outage never rejects and never approves. With «رفتن به صف بررسی دستی», the request goes to the manual queue with
  «نتیجه بررسی: خطای سرویس احراز» (D11); the customer sees «اگر سرویس احراز در دسترس نباشد، مدارک را همکار بررسی می‌کند.»
- National-card and face images are stored encrypted. Only staff with «احراز» can see them.
- Mock by default and no real identity data in mock mode, until the vendor contract is approved
  (`IMPLEMENTATION_DECISIONS.md` line 20).

## Level and document forms (F-UI-04, UI built in the QA fix pack phase F)

`/admin/settings/limits`, review with `?fixture=design&open=level | document`.

- **New level** («افزودن سطح» → «سطح تازه»): «نام سطح», «سقف یک خرید (تومان)», «سقف مجموع خرید (تومان)» (cumulative
  from sign-up, D5), «روش بررسی» (`auto` «سرویس خودکار» | `manual` «بررسی دستی همکار», V-03) and «راهنمای این سطح»
  (D27). `POST /api/admin/settings/levels` needs `settings`; caps are whole toman, the server keeps levels ordered
  (a higher level never has lower caps) and audits `settings.level.create`.
- **New document** («افزودن مدرک یا فیلد» on a level card): «نام مدرک», «نوع» (`image` «تصویر» | `text` «متن»),
  «اجباری». `POST /api/admin/settings/levels/:id/documents`. Image documents use the KYC upload rules of this stage
  (private storage, size/type checks, retention); a level used by pending reviews keeps its old document list for them.

## Verification reason sheet (F-UI-13 / D11, UI built in the QA fix pack phase F)

`/admin/verification`: «درخواست اصلاح» opens «درخواست اصلاح مدارک» (Select «علت اصلاح» from the reasons list, «توضیح برای
مشتری» multiline, prefilled from the decision card); «رد درخواست» stays the D11 ConfirmDialog with a required reason.
Review: `?fixture=design&open=revise | reject`.

- `POST /api/admin/verifications/:id/request-changes { reasonId, message }` and `/reject { reasonId, message }` need
  `verification`; the reason list is server data (`GET /api/admin/verifications/reasons`), the message is shown to the
  customer on the verification page and in the SMS (texts settings), audited with the reviewer, the held payment stays
  held (changes) or is released back to the wallet rules (reject).
