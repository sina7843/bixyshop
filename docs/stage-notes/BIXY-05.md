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
- `OrderDetailPage:اقدام‌های بیشتر`
- `QueuePage:claim`
- `QueuePage:refresh`

## Design decisions (phase E, owner-approved 2026-12-13)

- D8: manual wallet increase/decrease stays, only for staff with «مالی» (`finance`). The server rejects an adjustment without `finance`, without a reason, with a non-integer or zero amount, or a «کاهش» above the balance («موجودی کیف پول کمتر از این مبلغ است.»). Each adjustment is a wallet transaction of type «اصلاح دستی» with staff name, time, reason, amount and the balance after it (append-only, audited). The customer's own history shows «اصلاح کیف پول» and the amount, never the internal reason. The form fills the customer line and balance from `GET /admin/customers?phone=`.
