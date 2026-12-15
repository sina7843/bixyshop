# Design QA deltas (QA fix pack 2026-12-12)

Screens whose pixels change on purpose, and new screens or sheets. `npm run qa:design` may fail only on the
variants listed here; any other failure is a regression. The designer re-exports or approves each line.

## Changed screens

| Screen (variants) | Task | What changed |
|---|---|---|
| `s3-checkout-verify-account-cap--mobile-light` | S-11 | Fails before any change (1.02 %, max 1.00 %): its reference PNG is taller than the board. Known reference issue (canvas taller than the board), DECISIONS item 14; no layout change, no waiver. The tab bar sits where it does on cart-cap. |
| `s3-login-otp` (all 4: mobile/desktop × light/dark) | F-06 | OTP length 5 → 6 (launch-grade codes): the code row shows 6 boxes instead of 5 (fixture `codeLength: 6`). Still under the 1 % gate (mobile-light 0.95 %). |
| `s5-admin-modules` (all 4) | C8 | Modules without defined rules: the switch is disabled (`is-disabled`) and the card shows the reason «قواعد این بخش هنوز تعریف نشده است.» under the chips (mobile page 58 px taller); the «روشن/خاموش» chip follows the real state. |
| `s4-account-support` desktop ×2, `s5-admin-wallet` mobile ×2 (over the gate); also changed under the gate: `s4-account-support-chat`, `s5-admin-tickets`, `-discounts`, `-staff`, `-banners`, `-products`, `-texts-sms`, `-verification`, `-orders`, `s3-payment-result-canceled` | DS-03 | Status chips always show an icon: the `:icon="false"` chips now get their tone icon (ticket, wallet, discount, staff, banner, product, SMS text and verification states); neutral's default icon is info (was dots); canceled (FulfillmentChip, payment-result canceled) shows x-circle. Label chips that are not a status (home offer tag, article category) are plain `bx-chip` spans with no icon, unchanged. |
| `s3-checkout-verify-cart-cap`, `s3-checkout-verify-account-cap` desktop (under the gate) | DS-05 | The disabled «پرداخت» shows its reason «بعد از تأیید احراز فعال می‌شود» as 12 px `--fg-3` text under the button (was a title tooltip only). Any disabled Button with a reason does the same. |
| `s2-game` (no pixel change in the design fixture) | DS-04 | The BuyBar shows «اول یک بسته انتخاب کنید.» or «آی‌دی بازی را درست وارد کنید.» under the bar while it is disabled; the design fixture has a package and an ID, so the board is unchanged. |
| `s4-blog` mobile ×2, `s5-admin-orders--mobile-light` (over the gate); `s4-account-orders`, `s4-account-wallet` mobile, `s5-admin-orders--mobile-dark` (under the gate) | DS-07 | On mobile the `Pagination` under the list is a secondary Button «نمایش بیشتر» (appends the next page once the API serves it; hidden on the last page). Desktop keeps `Pagination`. |
| `s4-account-profile` (all 4) | DS-08, DS-11 | Phone field: lock icon and «شماره‌ی موبایل قابل تغییر نیست.» before the existing help line (TextField shows lockedReason and help together); «پیامک پاسخ تیکت» switch gets the description «با خاموش کردن پیامک، وضعیت در پنل همچنان نمایش داده می‌شود.» |
| `s2-game`, `s4-article`, `s3-order-detail` mobile (under the gate) | DS-10 | Below 768 px the Breadcrumb shows only its last two items (e.g. «بازی‌های موبایل › PUBG Mobile»); earlier items stay as screen-reader text, not links. |
| `s5-admin-dashboard` (all 4), `s5-admin-rates` (all 4) (under the gate) | D2 | Rate-service notice says sale of rate-dependent packages stops: «سرویس نرخ پاسخ نمی‌دهد؛ فروش بسته‌های وابسته به نرخ تا برگشت نرخ متوقف است.» (desktop lost «روش جایگزین: منتظر تأیید فنی.»); rates log line «… فروش بسته‌های وابسته به نرخ متوقف شد.» |
| `s5-admin-orders`, `s5-admin-dashboard`, `s5-admin-customers` (all under the gate except `s5-admin-orders--mobile-light`, already over it from DS-07: 1.16 %) | D3 | Unpaid order 1045 is not in the queue: only the PaymentChip «در انتظار پرداخت» (no «در صف» FulfillmentChip) in the orders table and list, the dashboard recent orders and the customer's recent orders. |
| `s2-colleague-queue` desktop ×2 (over the gate, desktop-light 1.34 %) | D4 | Every free queue row has its own orange primary «برداشتن» (was secondary on desktop). |
| `s5-admin-limits-levels` (all 4, over the gate: mobile-light 6.61 %), `s3-checkout-verify-account-cap` (mobile-light 1.04 %, S-11 variant; desktop under the gate) | D5 | Account cap is cumulative from sign-up: the «بازه محاسبه مجموع» Select is replaced by fixed text (KeyValueList «بازه محاسبه مجموع: از ابتدای عضویت»), content below moves up; checkout line «خریدهای قبلی (از ابتدای عضویت)» (was «از ۶ ماه پیش»). |
| `s5-admin-order-detail` (mobile ×2 + desktop-dark over the gate: mobile-light 2.04 %; desktop-light under) | D6 | The «پرداخت» summary shows the coupon like the customer side: «325 یوسی × ۲ اکانت» ۱٬۲۹۰٬۵۸۰, «520 الماس Free Fire» ۴۱۲٬۳۰۰, «کد تخفیف BIXY50» −۵۰٬۰۰۰ (green); total ۱٬۶۵۲٬۸۸۰ unchanged (one more line). |
| `s5-admin-wallet` (all 4, over the gate: mobile-light 3.49 %), `s5-admin-orders` mobile ×2 (mobile-dark now over the gate too), `s5-admin-dashboard` (under the gate) | D7 | Wallet samples agree and are never rounded: the 1037 row 1 refund is completed (TX-88281), so «برگشت وجه منتظر تأیید» lists only 1039 row 3, at that row's own paid price ۹۰۱٬۳۰۰ (was ۹۰۱٬۳۳۳ = 2,704,000 ÷ 3); order 1039 total ۲٬۷۰۳٬۹۰۰ (3 × 901,300) in orders and dashboard; pending-refund counts ۲ → ۱ (wallet stats, dashboard task). |
| `s5-admin-wallet` (already over the gate from D7) | D8 | Adjust form help «مشتری فقط «اصلاح کیف پول» و مبلغ را می‌بیند؛ دلیل داخلی می‌ماند.» (was «مشتری دلیل را در تراکنش‌هایش می‌بیند.», which contradicts D8). «کاهش» above the balance shows «موجودی کیف پول کمتر از این مبلغ است.»; controls render only with «مالی» (the design session has it, so no other pixel change). Customers «اصلاح کیف پول» is a link to `/admin/wallet?adjust=<phone>` (form opened for that customer). |
| `s5-admin-staff` (all 4, over the gate: mobile-light 1.23 %) | D9, D10 | Permission rows are exactly §9: «مشاهده», «ویرایش», «انجام سفارش», «تغییر مسئول», «مالی», «نرخ‌ها», «احراز», «محتوا», «تنظیمات» («پاسخ تیکت» removed); role columns follow ROLE_PERMISSIONS (پشتیبانی loses «احراز»). Login copy (desktop lead, mobile note): «همکاران با موبایل، کد پیامکی و کد برنامه‌ی احراز هویت وارد می‌شوند.» |
| `s5-admin-verification` (all 4, over the gate: mobile-light 6.45 %) | D11 | Reason Select label «علت اصلاح یا رد» (placeholder «برای اصلاح یا رد لازم است»); new «اطلاعات ارسالی» row «نتیجه بررسی: خطای سرویس احراز» (values «سیستمی» / «دستی، {نام همکار}» / «خطای سرویس احراز»), content below moves down; «رد درخواست» opens ConfirmDialog «رد درخواست احراز؟» (danger, reason Select). |
| `s5-admin-discounts` desktop ×2 (over the gate); mobile under the gate (the form opens from «کد جدید») | D12 | New-code form: scope Select «اعمال روی» with «همه بازی‌ها» / «بازی‌های انتخابی» / «بسته‌های انتخابی» (was «فقط برای» with single games), new Checkbox «روی بسته‌های تخفیف‌دار هم اعمال شود» under «هر مشتری فقط یک بار» (form 1 row taller). |
| `s5-admin-order-detail` (all 4, already over the gate from D6; mobile-light now 2.79 %) | D14 | The row in progress gets two more ghost actions «تغییر مسئول» and «برگشت به صف» (only with the `assign` permission; the design session has it). «تغییر مسئول» → ConfirmDialog «تغییر مسئول؟» with a «همکار» Select and the body «این ردیف به {نام همکار} سپرده می‌شود.»; «برگشت به صف» → ConfirmDialog «برگشت به صف؟» with a required reason. |
| `s4-account-support` (all 4: mobile now over the gate too, mobile-light 3.69 %), `s4-account-support-chat` (under the gate), `s5-admin-tickets` (under the gate) | D20 | Tickets name the order and the row: «سفارش 1042، ردیف 2، ۱۰ دقیقه پیش» in the ticket list (account + admin), the desktop thread head «سفارش #1042، ردیف 2، ساخته‌شده ۲۸ مهر» and the chat head «سفارش #1042، ردیف 2». Separator «، » instead of the task's «·», because the design copy rules (qa/config.json `middle-dot`, bixy-design/CLAUDE.md) forbid «·». |
| `s4-account-support` (all 4, already over the gate from DS-03/D20; mobile-light 3.28 %) | D21 | The «باز» tab lists only open tickets (2); the closed ticket «برگشت وجه سفارش 1024» is listed and counted under «بسته» (1); counts come from the tickets' status. |
| `s4-home` mobile ×2 (over the gate: mobile-light 5.06 %), desktop under the gate; `s5-admin-banners` (under the gate) | D22 | No internal notes or speed claims on the store: hero eyebrow «شارژ بازی با قیمت روز» (was «شارژ سریع بازی», also in the admin banner list/preview); the mobile offer card no longer says «پیشنهادها را مدیر دستی انتخاب می‌کند.» (its description line is left out, the card is shorter). |

## New UI

| Screen or sheet | Task | Where (`?fixture=design`) |
|---|---|---|
| Store mobile menu sheet «منو» | S-01 | `/?fixture=design&open=menu` (mobile width) |
| Store search (Modal desktop, full-height BottomSheet mobile) | S-02 | `/?fixture=design&open=search` |
| Search results page `/search` | S-02 | `/search?q=pubg&fixture=design`, empty: `/search?q=zzz&fixture=design` |
| Games directory `/games` | S-03 | `/games?fixture=design`, `/games?fixture=design&category=gift-cards` |
| Admin mobile «بیشتر» sheet | S-05 | `/admin?fixture=design&open=more` (below 1200 px) |
| Staff MFA enrollment with QR, key copy, 6-cell code (was a text-only stopgap) | S-07 | `/auth/mfa?fixture=design&step=setup` (code-only form: `/auth/mfa?fixture=design`) |
| Screen states: «این بخش هنوز آماده نیست» (unavailable), «بارگذاری نشد» + «تلاش دوباره» (error), per-list empty copy (`PageState`) | ST-01, ST-03, ST-04 | any screen with `?fixture=off` (unavailable), `?fixture=error`, `?fixture=empty`; e.g. `/account/orders?fixture=empty`, `/cart?fixture=empty`, `/admin/queue?fixture=error` |
| List filter/search with no match «موردی پیدا نشد» + «پاک کردن فیلترها» (`NoResults`) | ST-03 | e.g. `/admin/queue?fixture=design` or `/admin/products?fixture=design` (desktop), search «zzz» |
| Games directory: unavailable without the catalog, filter variant per category | ST-01, ST-03 | `/games?fixture=off` |
| Contact and payment result without fixtures: static copy, sample-only blocks (contact info values, order number, amounts, rows) left out | ST-02 | `/contact?fixture=off`, `/payment/result?status=failed&fixture=off`; `?fixture=design` unchanged |
| ConfirmDialog (Modal ≥768 px, BottomSheet below): row refund, refund approve/reject (reject asks a reason), manual wallet adjustment, block account, legacy level | DS-12 | `/admin/orders/1042?fixture=design` «برگشت وجه این ردیف»; `/admin/wallet?fixture=design` «تأیید برگشت وجه», «رد», «ثبت اصلاح»; `/admin/customers?fixture=design` «مسدود کردن حساب»; `/admin/customers/import?fixture=design` «افزودن پروفایل» with a level; gallery `/__design/components/ConfirmDialog` |

## Contract changes

DS props that differ from `bixyshop-design-handoff/.../components/index.d.ts` (the `.vue` file is the source).

| Component | Task | Change |
|---|---|---|
| `ConfirmDialog` | D14 | New optional `reasonLabel` (default «علت»): label of the reason field; with it the disabled reason reads «{reasonLabel} را انتخاب کنید.». The default slot gets `{ reason }`, so the body can name the choice («این ردیف به {نام همکار} سپرده می‌شود.»). Existing uses unchanged. |
| `TicketItem` | D20 | New optional `rowRef` (row number, Latin digits), as in the updated `index.d.ts`; renders «سفارش {orderRef}، ردیف {rowRef}» (comma, not «·»). |
