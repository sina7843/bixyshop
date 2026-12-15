# Stage notes (QA fix pack 2026-12-12)

UI built by the fix pack whose backend belongs to a later stage. One file per stage: `BIXY-02.md` … `BIXY-07.md`.

## Screens that are `unavailable` until their stage (ST-01)

With fixtures off (production, `?fixture=off`) a screen without an API shows «این بخش هنوز آماده نیست». Each stage
replaces that with a real loader: `useScreen(screenId, { load, isEmpty })` in `apps/web/src/fixtures/index.ts` gives
`loading` / `ready` / `empty` / `error` (failed request or 15 s without an answer) for free; the page keeps its
`<PageState>` for the non-ready states. The admin customers list (`GET /api/admin/users`, S-10) is the first real loader.

The map follows the recommended option of DECISIONS item 4 (blog, banners and texts → BIXY-02; discounts → BIXY-03;
legacy import → BIXY-04; wallet, queue and SMS → BIXY-05; modules → BIXY-07). That item is not ticked by the owner yet.

| Stage | Screens (route → screen id) |
|---|---|
| BIXY-02 catalog | `/` s4-home, `/games` (catalog), `/games/:slug` s2-game, `/blog` s4-blog, `/blog/:slug` s4-article, `/admin/products` s5-admin-products, `/admin/content/banners` s5-admin-banners, `/admin/content/texts` s5-admin-texts-sms (texts), `/admin/content/blog/:slug` s5-admin-blog-editor; contact info values on `/contact` (s4-contact) |
| BIXY-03 pricing | `/admin/rates` s5-admin-rates, `/admin/discounts` s5-admin-discounts |
| BIXY-04 KYC | `/account/verification` s4-account-verification, `/checkout/verify` s3-checkout-verify-*, `/admin/verification` s5-admin-verification, `/admin/settings/limits` s5-admin-limits-levels, `/admin/customers/import` s5-admin-legacy-import |
| BIXY-05 orders, payments, wallet | `/cart` s2-cart, `/account/orders` s4-account-orders, `/account/orders/:id` s3-order-detail, `/account/wallet` s4-account-wallet, payment figures on `/payment/result` (s3-payment-result-*; the static copy renders without them), `/admin/orders` s5-admin-orders, `/admin/orders/:id` s5-admin-order-detail, `/admin/queue` s2-colleague-queue, `/admin/wallet` s5-admin-wallet, SMS sending of `/admin/content/texts` |
| BIXY-06 support | `/account/support` s4-account-support, `/account/support/:id` s4-account-support-chat, `/admin/tickets` s5-admin-tickets, the `/contact` form submit |
| BIXY-07 admin operations | `/admin` s5-admin-dashboard, `/admin/settings/staff` s5-admin-staff, `/admin/settings/modules` s5-admin-modules |

Static without fixtures (ST-02): 404, no-access, legal drafts, `/contact` (copy and form), `/payment/result` (copy per `status`).
