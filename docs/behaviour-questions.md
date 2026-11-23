# BixyShop: behaviour questions from the design-handoff UI build

Source: `.design-work/behaviour-questions.json`, 160 questions raised by the agents that built the Vue screens from `bixyshop-design-handoff/bixy-design`. They are merged into 65 entries here. Every question is in exactly one entry; the source screens are listed under each entry (`account/…`, `store/…`, `admin/…` = `apps/web/src/pages/…`).

Authority used, highest first: `IMPLEMENTATION_DECISIONS.md` > `Requirements.md` (PRD) > current BIXY prompt > handoff `specs/business-rules.md` (BR), `specs/open-items.md` (OI), `specs/decisions.md`, `specs/requirements/*.fa.md` > handoff `CLAUDE.md`. The PRD wins on behaviour; the design wins on look.

Two-digit codes such as P06, C03 or A08 are the handoff requirement IDs (`specs/requirements/page-inventory.fa.md`), written "req. A11" where they could be confused with entry IDs. Entry IDs have no leading zero (A1–A19, B1–B31, C1–C7, D1–D8, L1–L3).

Buckets:
- **A. Answered.** A source already decides it. The answer is given with its citation; no owner input needed.
- **B. Engineering default.** A technical choice with no business impact. We take the stated default unless someone objects.
- **C. Owner decision.** A business, legal or product choice. Tick one option; ★ marks the recommended one.
- **D. External.** Waiting on a provider or technical confirmation that is already listed in `open-items.md` / `technical-confirmations.fa.md`.

## Summary

| Bucket | Entries | Source questions |
|---|---:|---:|
| A. Answered | 19 | 35 |
| B. Engineering default | 31 | 108 |
| C. Owner decision | 7 (+3 linked) | 8 |
| D. External / technical confirmation | 8 | 9 |
| **Total** | **65** | **160** |

The 3 "linked" C items (L1–L3) are open decisions already logged in `DECISIONS.md`. No single agent question asked them directly, but many of the questions depend on them. They are not counted in the totals.

| Stage | A | B | C | D | Total |
|---|---:|---:|---:|---:|---:|
| BIXY-01 Foundation, auth, shell | 4 | 9 | 1 | 1 | 15 |
| BIXY-02 Catalog and storefront | 2 | 6 | 1 (+L1) | 1 | 10 |
| BIXY-03 Pricing, FX, quotes | 1 | 1 | 1 | 1 | 4 |
| BIXY-04 KYC and risk | 2 | 3 | 0 (+L2) | 2 | 7 |
| BIXY-05 Checkout, payment, fulfilment | 3 | 8 | 3 | 2 | 16 |
| BIXY-06 Support | 3 | 1 | 0 (+L3) | 1 | 5 |
| BIXY-07 Admin ops and release | 4 | 3 | 1 | 0 | 8 |

Stage = the earliest BIXY stage that implements the behaviour. Cross-cutting UI rules (lists, undrawn states, copy) sit under BIXY-01, because that stage sets up the shell and the empty/loading/error states. Each later stage then applies them to its own screens. Screens that no prompt covers (blog, banners, discounts, wallet, colleague queue, modules, legacy import) are placed in the closest stage, pending L1.

## Answer these first

These block the earliest stages, in stage order:

1. **C1 – Legal pages and the «قوانین بیکسی‌شاپ» link** (BIXY-01): PRD §3.1 and BIXY-01 require them, but the handoff says not to add them yet.
2. **L1 – Scope of design-only screens** (BIXY-02 onwards): wallet, blog, banners, discount codes, colleague queue, modules and legacy import have no PRD section or BIXY prompt.
3. **C2 – Blog category tabs** (BIXY-02): P06 forbids new filters, but the boards draw them.
4. **C3 – Pricing model** (BIXY-03): the handoff has rate groups and no rounding; the PRD has four pricing modes, bulk cost and a rounding increment.
5. **L2 – Verification model** (BIXY-04): the handoff has two levels with caps; the PRD has an L0–L3 rule engine.
6. **C4 – Wallet and refunds to wallet** (BIXY-05): the PRD has no wallet. This decides whether C4's minimum top-up and the wallet screens are built at all.

D1 (OTP length and timers) also touches BIXY-01, but it does not block: we build it with configurable defaults.

---

## A. Answered by existing sources

### BIXY-01

**A1. Undrawn empty, loading, error and result states**
Screens: account/OrdersPage (no orders, empty filter), store/GamePage («افزودن به سبد» loading/added), store/ContactPage (sending/sent/failed), store/BlogPage (empty/loading), account/WalletPage (top-up result), account/SupportChatPage (composer sending/error).
Answer: OI "Not designed yet" says to use EmptyState (with the States images), Skeleton and Notice as their READMEs describe. The wallet top-up result uses the payment ResultState pattern (OI; P05). Several of these states are required by the specs: P02 asks for an "added" state, P08 for send/success/error, P06 for empty/loading and C01 for "no orders". Draft copy per B6, then send to design review.

**A2. Heading rules**
Screens: store/ArticlePage (h1 36/52px on the board), account/WalletPage (hidden h2 on mobile).
Answer: `specs/decisions.md` (client approved) sets h1 for store pages at 28px desktop / 24px mobile, so the article uses 28/24. The board's 36/52px is out of scale. If pixel QA flags it, a designer must sign a waiver; Claude never fills `approvedBy`. Every page has exactly one h1 (handoff CLAUDE.md). Wallet uses a visible h1 on desktop and a `bx-sr` h1 on mobile, not an h2.

**A3. Touch targets and unique accessible names**
Screens: admin/ProductsPage (36px image buttons), admin/TicketsPage (40px canned-text buttons), admin/StaffPage (repeated «اقدام‌های همکار»).
Answer: handoff CLAUDE.md requires touch targets of at least 44px on mobile. Small DS controls keep their visual size but get a 44px hit area on `pointer:coarse` (`bundle.css`). WCAG 2.2 AA requires zero axe violations, so the colleague's name is appended to each button's label (keep it).

**A4. «خروج از حساب»**
Screen: account/ProfilePage.
Answer: BIXY-01 §3 implements log out, which ends the server session (PRD §11 auth routes). Wire it up in BIXY-01.

### BIXY-02

**A5. Games directory, categories and search destination**
Screens: store/HomePage (category tiles, «همه بازی‌ها»), store/NotFoundPage («جست‌وجوی بازی»).
Answer: PRD §3.1 requires a home page, search and a games directory, and BIXY-02 §4 builds them. DECISIONS.md open item 5 notes the gap in the handoff. Routes (engineering default): `/games`, `/games?category=<slug>`, `/games?q=`. Build the directory from existing patterns and send it to design review.

**A6. Banner image in the dark theme**
Screen: admin/BannersPage (the mobile board shows the light image on the dark board).
Answer: `specs/decisions.md` says hero banners have separate light and dark images. The dark theme shows the dark image; the board is wrong.

### BIXY-03

**A7. Money is computed only on the server**
Screens: store/CartPage (remove row, coupon, payment method split), admin/RatesPage (price preview).
Answer: PRD §15.2 and §3.3 say pricing math is done on the server; PRD §6.2 requires a preview before publish; PRD §11 lists `POST /api/admin/pricing/simulate`; BR §6 and §8 apply. Totals, coupon effects and the wallet/gateway split all come from the API, and the browser never recalculates them. Rates preview: send the selected package to the simulate endpoint.

### BIXY-04

**A8. Verification page and checkout-verify states**
Screens: account/VerificationPage (pending, needs-fix, l2, unverified not drawn), store/CheckoutVerifyPage (after «ارسال برای بررسی»).
Answer: C03 and BR §5 list the states «احراز لازم نیست», «تکمیل‌نشده», «در انتظار بررسی», «نیازمند اصلاح», «تأییدشده», «ردشده». A service outage is a separate state and is never shown as a rejection («این خطا به معنی رد هویت شما نیست»). After approval the customer returns to the same cart (BR §5; PRD §5.4 fail closed). Build each state with Notice/ResultState and send to design review.

**A9. Review method per level or global**
Screen: admin/LimitsLevelsPage.
Answer: BR §5 says the admin sets the review method per level, along with name, requirements, guide and both caps. Keep one value per level. Which methods exist is D4.

### BIXY-05

**A10. Claim-conflict notice**
Screen: admin/QueuePage.
Answer: BR §7. A claim is a server-side lock. When the claim API reports that someone else already holds the row, show «این ردیف را همکار دیگری برداشت» and refresh that row to its new state (QueueCard `taken`). The notice can be dismissed.

**A11. Confirmation and reason on high-impact staff actions**
Screens: admin/OrderDetailPage (refund, assign), admin/VerificationPage (customer message on reject), admin/WalletPage (approve/reject refund), admin/CustomersPage (wallet correction, level change, block).
Answer: PRD §4.1 requires auditable refund authorization. PRD §5.5 requires recording who approved or denied and why. PRD §18.6 asks for explicit confirmation. BR §7 logs the person, time and reason for an assignee transfer. A08 requires the reason for a fix or rejection to be recorded. Req. A11 and the board note «هر اصلاح دستی با دلیل و نام شما ثبت می‌شود» apply too. Default:
- Every refund, reject, transfer, manual wallet change, level change and block opens a confirm dialog with a required reason.
- A verification fix or rejection needs a customer-facing reason (Select). Free-text detail is optional.

**A12. SMS behaviour on the texts screen**
Screen: admin/TextsSmsPage (the agent did not read the specs).
Answer: BR §10 and req. A16. SMS events (order placed, order statuses, «واریز شد», verification fix/reject) can each be switched on or off. Turning SMS off never removes the in-panel status. OTP is separate. In multi-account orders the message names the row. Texts are entered by management (OI). The specs define no time limit.

### BIXY-06

**A13. Support response hours**
Screen: account/SupportPage («هر روز ۹ تا ۲۴ (نمونه)»).
Answer: OI says approved site texts, including hours, are entered in admin. PRD §18.7 asks for published support hours. The value comes from settings and is never hard-coded.

**A14. Support request from an order**
Screen: account/OrderDetailPage («درخواست از پشتیبانی برای این سفارش»).
Answer: BR §10 and C05 say requests link to the order number and, when relevant, the row. Open the new-ticket form with the order (and row) already set, for example `account/support?new=1&order=<id>&row=<n>`. The request never changes the order itself (BR §4).

**A15. «تیکت جدید» form**
Screen: account/SupportPage.
Answer: C05 and BR §10 call for an order/row link and no attachments in the handoff. The categories come from PRD §8.1 (not delivered, wrong player ID, payment, KYC, code redemption, refund, other). Build it from DS patterns: BottomSheet on mobile, Modal on desktop. The attachment conflict is L3.

### BIXY-07

**A16. Prices are never abbreviated**
Screen: admin/DashboardPage («۴۸٫۶ میلیون»).
Answer: BR §6 and the handoff number rules say prices are never rounded and are printed with `formatToman`. Show the exact amount; the board's copy is wrong.

**A17. «خروجی فایل»**
Screens: admin/OrdersPage, admin/WalletPage.
Answer: BIXY-07 §1 says CSV, never including sensitive KYC or code values. Scope = the current filter and search. Exporting is a permissioned, audited action.

**A18. Main admin role is locked**
Screen: admin/StaffPage (mobile «مدیر» selection).
Answer: BR §9 says the main admin holds all permissions and opens or closes them for colleagues. Its matrix is read-only on every breakpoint.

**A19. Future-module switches and chips**
Screen: admin/ModulesPage.
Answer: BR "Scope", req. A16 and remaining-decisions #11. Referral and loyalty have no rules yet and stay off, and no half-built UI appears. Disable the Switch and give the reason «قواعد تعریف نشده». The "on" and "rules defined" chip states are not needed until rules exist.

---

## B. Engineering defaults (no owner input unless objected)

### BIXY-01 (cross-cutting, applied by each stage)

**B1. Lists are filtered and paged on the server**
Screens: account/OrdersPage, admin/OrdersPage, account/WalletPage, admin/TicketsPage, admin/LegacyImportPage, admin/VerificationPage (undrawn tabs), admin/WalletPage, admin/CustomersPage (mobile paging).
Default:
- Tabs, chips, search and the page number live in URL query params and go to the list API.
- Tab counts come from the API, so they match the list.
- A tab with no designed content reuses the same list with its filter and shows an EmptyState when empty.
- Desktop uses Pagination; mobile uses a «بیشتر» load-more button.
- Fixture filtering is removed when the API lands.

**B2. Slugs, IDs and endpoint names**
Screens: store/ArticlePage, store/HomePage, store/BlogPage, account/SupportPage.
Default:
- Game and article slugs come from the catalog/blog API. They are Latin kebab-case, unique, and editable in admin.
- Order, row and ticket IDs are generated by the server and shown in Latin digits, LTR.
- Endpoint names follow PRD §11 (`/api/...`) and are defined once in `packages/shared`.
- The agents' placeholder names are not contracts.

**B3. Selection in master/detail screens loads by ID**
Screens: store/GamePage («رویال پس» packages), account/SupportPage (desktop thread), account/SupportChatPage (`:ticketId`), admin/ProductsPage, admin/VerificationPage, admin/TextsSmsPage (template row), admin/CustomersPage.
Default: selecting an item (or switching a service) puts its ID in the URL and calls the detail endpoint. Show a Skeleton while it loads. Rows become clickable once the API exists.

**B4. Undrawn forms, sheets, menus and tab content**
Default (OI: "build from existing patterns, then send to design review"):
- Desktop uses a Modal; mobile uses a BottomSheet with the same fields as the desktop card.
- A mobile «اقدام‌های بیشتر» (dots) button opens a BottomSheet that lists the desktop's secondary actions.
- Every action that exists on desktop must also be reachable on mobile.
- All of these go to design review.

Screens by stage:
- BIXY-02: admin/ProductsPage (new game/service, package, form field, preview, image upload), admin/BannersPage («بنر جدید», «پیش‌نمایش»), admin/BlogEditorPage (cover, preview; an admin blog list screen is needed for the «بلاگ» breadcrumb), admin/TextsSmsPage (other tabs, «متن جدید»).
- BIXY-03: admin/RatesPage («گروه جدید»), admin/DiscountsPage (mobile «کد جدید»).
- BIXY-04: admin/LimitsLevelsPage («افزودن سطح», «افزودن مدرک یا فیلد»), admin/LegacyImportPage (upload and column-mapping steps, «فایل دیگر», mobile manual entry).
- BIXY-05: admin/OrdersPage (colleague picker, mobile filter sheet), admin/OrderDetailPage (mobile dots, «یادداشت داخلی» editor), admin/WalletPage (mobile «اصلاح دستی کیف پول»).
- BIXY-06: admin/TicketsPage (mobile dots, including «بستن تیکت»).
- BIXY-07: admin/StaffPage (invite, new role, per-colleague menu: deactivate, re-invite, remove).

**B5. Undrawn breakpoints and mobile/desktop differences**
Screens: store/CartPage and store/GamePage (tablet), store/ArticlePage (no TabBar), admin/OrdersPage (no mobile bulk select), store/LoginPage (desktop phone step), store/PaymentResultPage (failed/unknown desktop; no mobile delivery rows), account/SupportChatPage (desktop), store/GamePage (mobile info tabs), admin/RatesPage (mobile lacks log, refresh, combined order), admin/TicketsPage (mobile list), admin/BannersPage (reduced mobile form), admin/VerificationPage (mobile back/list), store/CheckoutVerifyPage (no mobile summary), admin/BlogEditorPage (mobile tabs), admin/LimitsLevelsPage (mobile level 2, desktop-only footnotes).
Default:
- Tablet (768–1199px) uses the desktop structure, single-column where the width is too narrow.
- Mobile can show less, but it must not lose function. Fields and actions that change data (banner dates, combined-order select, rate refresh, level-2 docs, ticket close) stay reachable on mobile in a collapsible section or sheet.
- Explanatory footnotes, logs and bulk selection may stay desktop-only.
- Build as drawn where a board exists, then send to design review.

**B6. Undrawn validation and error copy**
Screens: store/LoginPage, account/VerificationPage, admin/DiscountsPage, account/ProfilePage (email), admin/TicketsPage (note button label), admin/LegacyImportPage (phone), admin/VerificationPage, store/CheckoutVerifyPage, admin/WalletPage («دلیل»), admin/BlogEditorPage (empty title, duplicate slug).
Default:
- Write the copy to the DS rules: verb-first, no «لطفاً», «با موفقیت», «!».
- Keep all strings in one messages file, marked as proposed copy for content review.
- Server validation decides; client checks only mirror it.
- The internal-note button label is «ثبت یادداشت».

**B7. Navigation targets**
Screens: account/OrderDetailPage (breadcrumb), store/LoginPage (back), admin/QueuePage (mobile TabBar), store/HomePage («دیدن پیشنهاد»), admin/OrderDetailPage («پیام به مشتری», «پرونده مشتری»), account/SupportChatPage (order subtitle), admin/CustomersPage (orders link).
Default:
- Breadcrumb «حساب من» goes to `/account`, which redirects to orders.
- Back on the phone step goes to the page the user came from (or `/`); back on the OTP step goes to the phone step.
- Admin TabBar: صف → `/admin/queue`, سفارش‌ها → `/admin/orders`, احراز → `/admin/verification`, پشتیبانی → `/admin/tickets`, بیشتر → the sidebar in a sheet.
- An offer card opens its game page with the package preselected.
- Customer and ticket links open filtered lists (`?customer=`, `?order=`).
- The chat order subtitle links to the order detail.

**B8. Theme preference**
Screen: account/ProfilePage («پوسته»).
Default: theme is a device preference, not part of the profile. Add a `system` mode to `lib/theme.ts` that follows `prefers-color-scheme` changes. Store it in localStorage wrapped in try/catch.

**B9. «انصراف» on settings forms**
Screens: account/ProfilePage, admin/LimitsLevelsPage.
Default: reset unsaved fields to the last saved values and stay on the page. Theme is excluded (B8). Mobile has no cancel button; leaving the page with unsaved changes asks for confirmation.

### BIXY-02

**B10. Package names in RTL**
Screen: admin/ProductsPage («325 یوسی»).
Default: wrap only the number in `<span dir="ltr">` with tabular-nums and keep the text font. Do not wrap the whole name in `bdi`, which reorders it.

**B11. Home hero carousel**
Screen: store/HomePage.
Default: banners come from admin (req. A13). The dots and swipe change slides. Autoplay every 6s pauses on hover/focus and is off under `prefers-reduced-motion`. With one banner, no dots are shown.

**B12. Banner editing interaction and contrast check**
Screen: admin/BannersPage.
Default:
- Clicking a card loads it into the form.
- Reorder by drag on desktop, plus move up/down buttons that also work on mobile and keyboard.
- The "automatic contrast check" computes the WCAG ratio of title over image on upload. It only advises; it never blocks.

**B13. Article body and editor**
Screens: store/ArticlePage, admin/BlogEditorPage.
Default:
- Store the body as structured blocks: p, h2, list, link, image, notice, table.
- Use a maintained rich-text editor with exactly those toolbar items.
- Sanitize on the server. Editor and storefront share one renderer.

**B14. SEO character counters**
Screen: admin/BlogEditorPage.
Default: fixed limits of 60 (title) and 160 (description) as soft warnings that never block. Count live while typing.

**B15. «زمان انتشار»**
Screen: admin/BlogEditorPage.
Default: a Jalali date/time picker in Tehran time, stored as UTC (PRD §12).

### BIXY-03

**B16. Discount form details**
Screen: admin/DiscountsPage.
Default:
- «سقف تخفیف» shows only for percent discounts; the «مقدار» suffix switches to «تومان» for a fixed amount.
- Clicking a row loads that code into the form with the heading «ویرایش کد».
- The «تخفیف بسته‌ها» tab lists package-level discounts set on packages (req. A04), using the same list pattern.

### BIXY-04

**B17. Cap and money inputs**
Screen: admin/LimitsLevelsPage.
Default:
- Numeric input that accepts Persian and Latin digits and groups with «٬».
- The unit is always explicit («تومان»). Stored as integer IRR (×10).
- Server validation decides (PRD §15.9; IMPLEMENTATION_DECISIONS money rules).

**B18. Account-cap bar**
Screen: store/CheckoutVerifyPage.
Default: the API returns recorded total, cart amount and cap. The bar fills to at most 100% and shows an "over cap" marker when exceeded. Nothing is computed in the browser.

**B19. KYC document viewer**
Screen: admin/VerificationPage («برای بزرگ‌نمایی روی تصویر بزنید»).
Default: a Modal lightbox. Images come from authorized, short-lived URLs with no caching and are never in public storage (PRD §10, §12).

### BIXY-05

**B20. Cart row edit and «افزودن بسته برای اکانت دیگر»**
Screen: store/CartPage.
Default:
- Edit opens `/games/:slug?row=<id>` with that row's package and account prefilled. Saving updates the same row.
- "Add for another account" opens the same game and package with an empty account form; nothing is copied (BR §4).
- The game slug comes from the cart API.

**B21. Payment rows on the order detail**
Screen: account/OrderDetailPage.
Default: «مبلغ کل» always shows. «از کیف پول» and «کد تخفیف» show only when non-zero. «از درگاه» and «کد پیگیری درگاه» show only when the gateway was used (BR §8).

**B22. Tab and chip semantics in queues**
Screens: admin/QueuePage, account/SupportPage.
Default:
- «بدون مسئول» = no assignee.
- «در صف» = every unfinished row the user may see.
- «مال من» = assignee is me; «نیازمند پیگیری» = follow-up; «واریز شده» = done.
- Support «باز» = every ticket not `CLOSED`.
- Counts come from the server (B1).

**B23. Recording a delivery from the queue**
Screen: admin/QueuePage («جزئیات و ثبت», «ثبت واریز»).
Default: open the order detail scrolled to that row, where fulfilment evidence is recorded (PRD §4.2). There is no separate queue sheet.

**B24. Per-row admin actions for other statuses**
Screen: admin/OrderDetailPage.
Default:
- A follow-up row gets the same actions as an in-progress row: «واریز شد», refund, return to queue.
- "Partial" is an order state, not a row state.
- Canceled and refunded rows get no actions, only history (BR §7–8).

**B25. Unknown payment result board**
Screen: store/PaymentResultPage (cart count 3 alongside order #1042).
Default: the order is created when payment starts (PRD §4.2 `PAYMENT_PENDING`), and the cart is emptied at that moment. Cart badges come from the server. The board's mismatch is a design error; report it to design.

**B26. Payment status polling and retry actions**
Screen: store/PaymentResultPage.
Default:
- Poll the order's payment status every 15s, backing off, for up to 10 minutes. Then show «بررسی دوباره».
- «پرداخت دوباره» creates a new idempotent payment attempt for the same order.
- An unknown status never turns into success or failure on its own (BR §8).

**B27. SMS length counter**
Screen: admin/TextsSmsPage.
Default: count on the client for live feedback: Persian (UCS-2) is 70 characters for one SMS and 67 per part after that. The server recounts with the real variable values for the preview and for sending.

### BIXY-06

**B28. Contact subject field**
Screen: store/ContactPage.
Default: optional, as on the board. Name, contact and message are required.

### BIXY-07

**B29. Dashboard ranges and links**
Screen: admin/DashboardPage.
Default:
- امروز = the Tehran calendar day; ۷/۳۰ روز = rolling windows including today (BIXY-07 §1, Tehran timezone).
- Cards link to the filtered lists: `/admin/verification`, `/admin/tickets?tab=unanswered`, `/admin/orders?chip=followup`, `/admin/wallet?tab=refund-pending`, `/admin/orders/:id`.

**B30. Saving staff permissions**
Screen: admin/StaffPage.
Default: an explicit «ذخیره دسترسی‌ها» on both breakpoints, followed by a confirm. Each save is one audited change (BIXY-07 §2); nothing saves per click. PRD §2 roles become seeded permission presets over the BR §9 atomic permissions.

**B31. No-access view**
Screen: admin/NoAccessView.
Default: «درخواست دسترسی از مدیر» creates one admin notification per user, page and day, then shows a "sent" Notice. The page label comes from the route's `meta.title` instead of the local map.

---

## C. Owner decisions

### Linked prerequisite decisions (already open in `DECISIONS.md`, not counted)

**L1. Scope of design-only screens** (BIXY-02 onwards)
Affects: account/WalletPage, admin/WalletPage, store/BlogPage, store/ArticlePage, admin/BlogEditorPage, admin/BannersPage, admin/DiscountsPage, admin/QueuePage, admin/ModulesPage, admin/LegacyImportPage, admin/TextsSmsPage.
Conflict: the handoff marks these as firm client scope. The PRD and the BIXY prompts do not cover the wallet, blog, banners, modules or legacy import. Discount codes are only partly covered (PRD §6.5), and so is the colleague queue (PRD §7 admin order queue).
- [ ] ★ Accept all into the MVP and map them to stages: blog/banners/texts → BIXY-02, discounts → BIXY-03, legacy import → BIXY-04, wallet/queue/SMS texts → BIXY-05, modules → BIXY-07. Record this in DECISIONS.md.
- [ ] Accept the queue and discounts now; defer the blog, banners, modules and legacy import (they stay as fixture-only UI).
- [ ] Defer all design-only screens until after the MVP.

**L2. Verification model** (BIXY-04)
Conflict: PRD §5 is an L0–L3 engine with AND/OR rules, single-item and velocity rules, and Shahkar matching. The handoff (BR §5) has two admin-defined levels with a per-purchase cap and an account cap.
- [ ] ★ Build the PRD engine. Ship it pre-configured as the handoff's two levels (L1 = «سطح ۱», L2 = «سطح ۲»), with cart-total and cumulative rules, so the admin screen shows caps.
- [ ] Build only the handoff's two-level cap model and defer the rule engine. This conflicts with BIXY-04's acceptance criteria.

**L3. Ticket attachments** (BIXY-06)
Conflict: PRD §8.1 and BIXY-06 call for screenshots with malware scanning. The handoff and the client (remaining-decisions #8) say tickets take no images or files.
- [ ] ★ No attachments, as the client decided. Record the PRD deviation and adjust BIXY-06 tests.
- [ ] Allow screenshots per the PRD (needs a design change).

### BIXY-01

**C1. Legal pages and the «قوانین بیکسی‌شاپ» link**
Screen: store/LoginPage (href="#", no terms route).
Conflict: PRD §3.1 and BIXY-01 §5 require terms, privacy, refund and delivery pages as placeholders marked for approval. The handoff says they are not confirmed and asks for no footer links.
- [ ] ★ Create draft pages marked «پیش‌نویس، در انتظار تأیید». Link them from the login consent line and checkout only; add footer links after legal approval.
- [ ] Create draft pages and link them from the footer too (full PRD).
- [ ] No pages yet; remove the terms sentence from login until approval.

### BIXY-02

**C2. Blog category tabs**
Screen: store/BlogPage.
Conflict: P06 says search, categories and new filters need a separate decision, but both boards draw the tabs «همه», «راهنمای خرید», «احراز و پرداخت», «ترفند بازی».
- [ ] ★ Keep the tabs, with categories managed in the admin blog editor. This approves the scope the boards show.
- [ ] Remove the tabs for the MVP (strict P06) and send the design back for an update.
- [ ] Keep only «همه» until there are enough articles.

### BIXY-03

**C3. Pricing model**
Screens: admin/ProductsPage, admin/RatesPage (formula «منتظر تأیید فنی»).
Conflict:
- Handoff (BR §6): toman cost = USD price × rate-group rate, plus percent and/or fixed profit. Several manual or live rate groups. **Never round.**
- PRD §6 and BIXY-03: the modes `FX_BASED`, `BULK_COST` (weighted-average actual batch cost and target gross margin), `FIXED_IRR` and `CUSTOM_FORMULA`, plus margin floors, a rounding increment, staged publication and rollback.
Options:
- [ ] ★ Build the PRD engine. A rate group becomes a named, versioned USD→IRR rate. Percent + fixed profit become the `FX_BASED` markup + fixed fee. The rounding increment is fixed at 1 IRR (= no rounding). `BULK_COST` and `FIXED_IRR` stay available but are hidden until used.
- [ ] Handoff model only (rate group × USD + profit); defer `BULK_COST`, `FIXED_IRR` and `CUSTOM_FORMULA`. This fails BIXY-03 acceptance criteria 2 and 3.
- [ ] PRD model with a real rounding increment (for example 1,000 IRR). This contradicts the client's "no rounding".
The order of percent vs fixed profit is D3.

### BIXY-05

**C4. Wallet, refunds to wallet and minimum top-up**
Screen: account/WalletPage (minimum 50,000 marked «نمونه», no wording for a below-minimum error).
Conflict:
- The handoff (BR §8, firm) has a wallet: top-up, purchase, refunds to wallet, and no bank withdrawal, ever.
- The PRD has no wallet. PRD §4.1 says refunds go through approved, traceable channels, and PRD §4.2 says not to assume customer-protection exemptions.
- IMPLEMENTATION_DECISIONS says the refund policy needs owner approval and legal review.
Options:
- [ ] ★ Wallet in the MVP as designed. The minimum top-up (and an optional maximum) are admin settings with no hard-coded value. "No withdrawal" and "refund to wallet only" stay review-required until legal sign-off.
- [ ] Wallet in the MVP, but refunds go back to the original gateway by default; wallet credit only if the customer chooses it.
- [ ] No wallet in the MVP: gateway only, refunds through the PSP (cart and order screens lose the wallet split).
Minimum top-up value if the wallet is kept: ________ تومان.

**C5. Which customer filter a refunded order belongs to**
Screen: account/OrdersPage (order 1024: refunded, 0 of 1 rows delivered).
- [ ] ★ When every row is finished (delivered or refunded), the order goes under «انجام‌شده» and shows a refund chip.
- [ ] Add a separate «برگشت‌خورده» filter tab.
- [ ] Keep it under «در حال انجام» until support closes it.

**C6. Saved game IDs in the customer profile**
Screen: account/ProfilePage («افزودن», «ویرایش», «حذف» drawn, no form).
Conflict: C06 says profile fields should not multiply without a need. PRD §3.2 says to collect only the identifiers a fulfilment method needs. The boards draw a saved-accounts list.
- [ ] ★ Keep it. The customer explicitly saves a game ID (with a label), which can prefill the package form. Add/edit uses B4 patterns; delete needs a confirm. Never filled in automatically from orders.
- [ ] Keep it, but fill it automatically from past orders (delete only).
- [ ] Remove it from the MVP.

### BIXY-07

**C7. Who sees the customer list and full phone numbers**
Screens: admin/NoAccessView (the board locks «مشتریان» for «انجام سفارش», but the router gives it to 'view'), admin/CustomersPage (full phone shown to anyone with 'view').
Context: req. A07 says sensitive data is for authorized roles only. PRD §2 gives support agents no raw national ID and gives fulfilment operators minimal identifiers.
- [ ] ★ A dedicated «مشتریان» permission opens the page. The phone is masked (`0912***4567`) for anyone without it. National ID and documents need the verification permission.
- [ ] 'view' opens the page with the full phone, as built.
- [ ] 'view' opens the page with the phone always masked; the full number only for the finance or verification permission.

---

## D. Waiting on external or technical confirmation

**BIXY-01. D1. OTP length, expiry and resend wait**
Screen: store/LoginPage (static 01:45, «ارسال دوباره» state).
Status: OI "OTP length, expiry and resend wait"; the design's 5 digits is a sample.
Interim: configurable values, a live countdown, and «ارسال دوباره» enabled at zero; mock SMS only (IMPLEMENTATION_DECISIONS).

**BIXY-02. D2. Package form field types and game-ID validation**
Screen: store/GamePage («۱۰ رقم، درست است», marked «منتظر تأیید فنی»).
Status: technical-confirmations §2; OI. Interim: an admin-defined field schema with required/format rules evaluated on the server.

**BIXY-03. D3. Order of combined profit (percent then fixed, or the reverse)**
Screen: admin/RatesPage («ترتیب سود ترکیبی»).
Status: OI; remaining-decisions #1. Interim: PRD §6.3 formula A (percent first, then fixed fee) as a configurable default.

**BIXY-04. D4. Verification fields per level, review method and outage alternative**
Screens: account/VerificationPage, store/CheckoutVerifyPage (fields and the JPG/PNG 5 MB hint are samples).
Status: technical-confirmations §1–2; OI. Interim: render the fields from admin settings, use the mock provider, fail closed (PRD §5.4).

**BIXY-04. D5. Legacy profile file structure and level mapping**
Screen: admin/LegacyImportPage (column names and level keys are samples; confirm-checkbox wording).
Status: OI; technical-confirmations §1 (last bullet). Imported levels are recorded only after an admin confirms them (BR §11).

**BIXY-05. D6. Bank refund period after a failed payment**
Screen: store/PaymentResultPage («(مدت دقیق: منتظر تأیید فنی)»).
Status: OI providers (payment gateway); IMPLEMENTATION_DECISIONS (mock payments, ZarinPal/NextPay only candidates). Keep it as an admin text until a PSP is contracted.

**BIXY-05. D7. SMS provider and endpoints**
Screen: admin/TextsSmsPage.
Status: OI providers; IMPLEMENTATION_DECISIONS (deterministic mock SMS, provider undecided).

**BIXY-06. D8. Chat provider and guest «شروع گفت‌وگو» target**
Screen: store/ContactPage.
Status: OI providers (chat); PRD §8.3; IMPLEMENTATION_DECISIONS (SupportAdapter, Chatwoot as evaluation target). Already decided: chat is open to guests and members (remaining-decisions #8), and the ticket form must work when chat is down (PRD §8.2).
