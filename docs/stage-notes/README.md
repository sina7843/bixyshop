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

## Later phases

- Physical goods and account addresses: later phase (client voice 2026-10-17; business-rules §2).

## Client voice overrides (2026-10-17)

The client's voice brief wins over the boards and the spec (owner, 2026-12-13). These rules need edits in protected
documents, which only the tech lead makes (PRD-01). Later stages follow this table; until the lead has edited the
documents, build only the UI part, and never collect or store game passwords.

| Protected document | Rule from the client's voice |
|---|---|
| `IMPLEMENTATION_DECISIONS.md` line 22: "do not … store game passwords" | Needed for login-delivery packages (V-04). The tech lead must change this line before BIXY-02/05 collect any password. Until then, UI only. |
| §1.1 goal 3, §6.2: one daily USD→IRR rate | Several named dollars («دلار عمومی», «دلار پابجی» …), each clearly labelled, each manual-daily or live. A package uses one dollar. |
| §6.1 `BULK_COST` (weighted acquisition cost) | Not in MVP. Discounted supply is handled with a cheaper named dollar, the client's own method. |
| §6.1, §6.3: rounding increment | No rounding increment. Decimal steps, then a whole toman. |
| §6.1 per-SKU margin | Profit per package: percent, fixed toman, or both. «ثابت» (manual toman price) is the temporary manual override §6.1 already allows. |
| §1.2: no game-account passwords | Allowed only for packages with a «رمز» field, under V-04's rules. Email OTPs and recovery codes are still never stored. |
| §5.4: Finnotech, api.ir | Zohal first (client), the others as alternatives, behind an adapter. |
