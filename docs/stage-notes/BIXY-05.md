# BIXY-05 stage notes (from the QA fix pack 2026-12-12)

Checkout, payments and fulfilment work that the fix pack found but did not build, so BIXY-05 picks it up.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `CartPage:editRow`
- `CartPage:removeRow`
- `CartPage:applyCoupon`
- `CartPage:removeCoupon`
- `CartPage:changeMethod`
- `CartPage:pay`
- `CheckoutVerifyPage:submit`
- `GamePage:addToCart`
- `PaymentResultPage:retryPayment`
- `PaymentResultPage:recheck`
- `WalletPage:pay (account top-up)`
- `WalletPage:submitAdjust (admin)` (after ConfirmDialog «اصلاح کیف پول»; the customers page «اصلاح کیف پول» opens this form via `/admin/wallet?adjust=<phone>`, D8)
- `WalletPage:خروجی فایل`
- `OrdersPage:assign`
- `OrdersPage:exportFile`
- `WalletPage:approveRefund`, `WalletPage:rejectRefund` (admin; reject sends the reason from the ConfirmDialog, DS-12)
- `OrdersPage:more (admin)`, `OrdersPage:more (account)`, `WalletPage:more (account)`: mobile «نمایش بیشتر» (DS-07) appends the next page (`?page=n+1`) to the list; hide it on the last page
- `OrderDetailPage:act`
- (`OrderDetailPage:اقدام‌های بیشتر` is gone: F-UI-07 made the mobile «⋮» a sheet of the same actions, which use `OrderDetailPage:act` and the ConfirmDialogs)
- `QueuePage:claim`
- `QueuePage:refresh`

## Design decisions (phase E, owner-approved 2026-12-13)

- D8: manual wallet increase/decrease stays, only for staff with «مالی» (`finance`). The server rejects an adjustment without `finance`, without a reason, with a non-integer or zero amount, or a «کاهش» above the balance («موجودی کیف پول کمتر از این مبلغ است.»). Each adjustment is a wallet transaction of type «اصلاح دستی» with staff name, time, reason, amount and the balance after it (append-only, audited). The customer's own history shows «اصلاح کیف پول» and the amount, never the internal reason. The form fills the customer line and balance from `GET /admin/customers?phone=`.
- D14: a taken row has «تغییر مسئول» (`POST /admin/orders/:orderId/rows/:row/assign { staff }`, only staff with «انجام سفارش» can be chosen) and «برگشت به صف» (`…/unassign { reason }`, reason required; the row becomes unassigned and free in the queue). Both need the `assign` permission, are audited with the staff name and reason, and run after ConfirmDialog. The mobile «⋮» menu gets the same actions (F-UI-07).
- D29: every wallet transaction has a status (`done` «انجام‌شده», `failed` «ناموفق», `unknown` «نامشخص», e.g. a gateway charge whose result is not yet known); the admin transactions API returns it and only `done` transactions change the balance.

## Client voice V-04: sensitive order fields («رمز») (2026-10-17 brief)

Security gate: `IMPLEMENTATION_DECISIONS.md` line 22 ("do not … store game passwords") and `Requirements.md` §1.2 still
forbid this. BIXY-02 and BIXY-05 must not collect or store real passwords until the tech lead has changed line 22
(PRD-01). Even after PRD-01, email OTPs and recovery codes are never stored.

When PRD-01 allows it:
- Sensitive values are encrypted at rest with their own key.
- The API sends them masked: cart, customer order detail and admin order detail show «رمز: ••••••», never the value
  (staging review state `?state=login` on `/cart`, `/account/orders/:id`, `/admin/orders/:id`, `/admin/queue`).
- Only the row's assignee can reveal them, and only while the row is «در حال انجام» (ghost Button «نمایش رمز» on the
  colleague queue and admin order detail: `QueuePage:نمایش رمز`, `OrderDetailPage:نمایش رمز`,
  `POST /admin/orders/:orderId/rows/:row/secret`). Every reveal is audited: who, when and which row.
- Values are purged when the row becomes «واریز شد», is refunded or is canceled.
- Values never appear in logs, SMS, chat, exports, analytics or error reports.

## Admin order detail mobile «⋮» (F-UI-07, UI built in the QA fix pack phase F)

Below 1200 px «اقدام‌های بیشتر» opens the sheet «اقدام‌های سفارش #{n}» (review: `/admin/orders/1042?fixture=design&open=actions`):
the desktop tools «پیام به مشتری» and «یادداشت داخلی», then per open row its actions (in progress: «ثبت انجام ردیف n»,
«نیازمند پیگیری», «تغییر مسئول» / «برگشت به صف» with `assign`, «نمایش رمز» for the assignee; in the queue: «تخصیص به
همکار»; both: «برگشت وجه این ردیف»). Refund, reassign and return to queue go through the same ConfirmDialogs as the row
buttons. No new endpoints: the sheet calls the row endpoints listed under `OrderDetailPage:act`; the server still checks
permission and row state for each, and the sheet should be built from the actions the API allows per row.

## Payment pending vs unknown (F-UI-10 / D25, UI built in the QA fix pack phase F)

`/payment/result?status=pending` («پرداخت در انتظار تأیید», «تأیید بانک معمولاً چند دقیقه طول می‌کشد. این صفحه خودش
به‌روز می‌شود.») is separate from `status=unknown` («در انتظار پاسخ درگاه», board unchanged). Review:
`/payment/result?status=pending&fixture=design`.

- The gateway callback decides: `pending` = the bank accepted the payment and its verify/settle step is still running;
  `unknown` = no usable answer (timeout, callback missing). Never show `success` before verify.
- Both pages poll `GET /api/payments/:id/status` (the «بررسی دوباره» button calls it too, `PaymentResultPage:recheck`)
  with backoff, and stop polling on a final state; the customer also gets the SMS. Reconciliation turns an old
  `unknown` into `success` or `failed` (and refunds the wallet share on failure).

## Wallet top-up result (F-UI-09, UI built in the QA fix pack phase F)

`/account/wallet/result?status=success|failed|pending|unknown` (same template as the payment result, review with
`&fixture=design`, sample `s4-wallet-result.ts`): «کیف پول شارژ شد» / «شارژ انجام نشد» / «شارژ در انتظار تأیید» /
«نتیجه شارژ هنوز مشخص نیست», action «بازگشت به کیف پول» (pending and unknown also «بررسی دوباره»).

- The gateway callback of a top-up (`WalletPage:pay`) redirects here with the top-up's status; details «مبلغ شارژ»
  and «شماره پیگیری» come from `GET /api/account/wallet/topups/:id` (own top-ups only).
- Credit the wallet only after verify, once (idempotent on the gateway reference), in the same ledger transaction as
  the top-up row; pending/unknown follow the payment polling and reconciliation rules (F-UI-10 above).
