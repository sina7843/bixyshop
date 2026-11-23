# BixyShop design handoff (for Claude Code)

This folder is the approved design of **BixyShop (بیکسی‌شاپ)**, a Persian (RTL) store for in-game currency and gift cards, with a customer panel and a shared admin/colleague panel. It contains the design system, a reference image for every screen in light and dark at mobile (390px) and desktop (1440px), the behaviour specs, and a QA kit that proves the implementation matches the design.

Place this folder at the root of the app repo as `bixy-design/`, then run `node bixy-design/tools/install-claude.mjs` once. It copies the slash commands, the reviewer agent and the QA hook into the repo's `.claude/`, and adds `@bixy-design/CLAUDE.md` to the root `CLAUDE.md`.

## Sources of truth, in order

1. `pages/reference/<variant>.png`: what each screen must look like. Pixel reference, 1x.
2. `design-system/README.md` and `design-system/components/<Name>/README.md`: rules for colour, type, spacing, copy and each component. Persian.
3. `specs/business-rules.md`, then `specs/requirements/*.fa.md`: behaviour. The requirements docs win on behaviour; the design wins on look.
4. `pages/source/stage*/<File>.dc.html`: the design source. Read it for structure, exact copy and the **sample data** of each screen. It is design markup, not production code. `<x-import component-from-global-scope="Bixy.X" ...>` means "DS component X with these props"; `{{name}}` values come from the `<script>` data at the bottom of the same file.
5. `design-system/components/bundle.js` + `bundle.css` + `index.d.ts`: a working React 18 reference implementation of every DS component (global `Bixy`). Port it to the app's stack, or use it directly if the app is React. `index.d.ts` is the prop API.

`pages/pages.json` lists every screen: id, requirement ids (P/C/A codes from the requirements), a suggested route, the four variants with viewport size, reference image, design source and the DS components it uses. `design-system/components.json` does the same for components.

## Non-negotiable rules

- `<html lang="fa" dir="rtl">`. Logical CSS properties (`margin-inline-start`, `inset-inline-end`). Directional icons flip: "next" is `chevron-left`.
- Fonts: `Ravi` for text and `Bixy Num` (the RaviNum2 files: Ravi with Persian digits slightly opened, called "Ravi Num" in `tokens.json`) first in the stack: `"Bixy Num", "Ravi", Tahoma, "Segoe UI", sans-serif`. `@font-face` rules in `design-system/tokens/fonts.css`, files in `design-system/fonts/`. The client holds the licence.
- Colours, radii, spacing, shadows and type only from `design-system/tokens/` (`tokens.css` custom properties or `tokens.json`). No other hex values. QA fails any non-token colour.
- Themes: light is default; dark is `[data-theme="dark"]` on `<html>`, same tokens. Every screen exists in both.
- **One orange primary action per view** (`--action`, text `--on-action` near-black, never white). The only approved exception is the colleague queue, where every free row has its own «برداشتن». Orange is a fill for that button (and the cart badge), never the only cue as a thin border or lone icon on white (2.9:1).
- Copy: no «لطفاً», no «با موفقیت», no «!», no «·», no «تحویل فوری». Verb-first labels.
- Fixed terms, never swapped: «پرداخت تأیید شده» = money received from the customer (PaymentChip). «واریز شد» = the service was delivered inside the game (FulfillmentChip).
- Numbers: prices in Persian digits with «٬» separators and «تومان», **never rounded** (`Bixy.formatToman`). Game IDs, order and row numbers, phone numbers, codes and package amounts (`325 یوسی`) use Latin digits, `dir="ltr"`, tabular-nums.
- One cart row = one package for one game account. Two identical packages for two IDs are two rows, one payment, two independent deliveries.
- Status is never shown by colour alone: chips carry text and an icon.
- Touch targets ≥ 44px on mobile (`control-md`). Small DS controls get a 44px hit area on coarse pointers (see `bundle.css`, `@media (pointer:coarse)`).
- Accessibility: WCAG 2.2 AA, axe must report zero violations. Unlabelled Checkbox/Switch get `aria-label`; horizontally scrolling tables get `tabindex="0"`, `role="region"` and a unique `aria-label`; Modal/BottomSheet titles are `h2`.
- Every page has exactly one `h1`. Where the design shows no visible page title (home, payment result, 404, no-access, chat), use a visually hidden `h1` (class `bx-sr`).
- h1 scale: store pages 28px desktop / 24px mobile; panels (customer panel, admin, colleague queue) 24px desktop / 20px mobile.
- Images: only the files in `design-system/assets/`. No official game logos or currency icons (copyright decision). Game covers fall back to `game-placeholder.png`.
- Login is OTP only and is not a verification level. Verification (level 1 / level 2) is required before payment when the cart total reaches the per-purchase cap **or** the account's cumulative purchases reach the account cap; both caps are admin settings and can be active together.
- Tickets have no attachments. The wallet has no bank withdrawal. Customers cannot edit, cancel or re-order a placed order.
- Admin-panel values (caps, level documents, SMS texts, game currency images) are entered by management after launch. Never hard-code the sample values.

Full list with reasons: `specs/business-rules.md`. Things that are still open: `specs/open-items.md`.

## Contract the QA kit relies on

Build these from the start; they cost little and make design QA automatic.

- **Design fixtures:** with `?fixture=design` (dev and staging only) every screen renders exactly the sample data of its design source, signed in as the sample user, so the page can be compared with the reference pixel by pixel. Keep fixtures in one place, generated from `pages/source`.
- **Theme switch:** `<html data-theme="light|dark">`. QA sets the attribute after load; the page must re-theme without reload.
- **Component gallery:** `/__design/components/:name?theme=light|dark` renders the same content as `design-system/components/<Name>/preview.html` on a 900px canvas (dev and staging only).
- **Routes:** `bixy-design/qa/routes.json` maps every variant id to a URL. Generate it with `npm --prefix bixy-design/qa run routes`, then correct it to match the router.
- Primary buttons keep the class `bx-btn--primary` or carry `data-ds-variant="primary"` so the one-orange rule can be counted.

## Workflow

1. `/bixy-setup`: tokens, fonts, RTL base, theme switch, DS components, fixtures and the component gallery.
2. `/bixy-implement <screen-id>`: build one screen (all four variants) and loop on its QA until it passes. Order: `pages/pages.json` order, stage 2 first (game, cart, queue), because they define the shared patterns.
3. `/bixy-qa`: the full design QA. It runs every page and component variant, fixes what fails, and repeats until the report says 100%. While a QA session is open a Stop hook will not let the session end below 100%.

Run the QA on Linux (CI, WSL2 or the Playwright 1.56.0 Docker image): the references were rendered by Linux Chromium. QA output lives in `bixy-design/qa/report/` (`summary.md`, `summary.json`, `actual/`, `diff/`). A deviation the designer accepts goes into `bixy-design/qa/waivers.json` with the designer's name in `approvedBy`; Claude must never fill `approvedBy` itself.

## Screens

| Screen id | Requirement | Route (suggested) |
|---|---|---|
| `s2-game` صفحه بازی | P02 | `/games/:gameSlug` |
| `s2-cart` سبد و ادامه خرید | P03 | `/cart` |
| `s2-colleague-queue` صف همکاران | A01 | `/admin/queue` |
| `s3-login-phone` ورود | P04 | `/login` |
| `s3-login-otp` ورود | P04 | `/login?step=otp` |
| `s3-checkout-verify-cart-cap` احراز به‌خاطر سقف یک خرید | C03, P03 | `/checkout/verify?reason=cart-cap` |
| `s3-checkout-verify-account-cap` احراز به‌خاطر سقف مجموع خرید حساب | C03, P03 | `/checkout/verify?reason=account-cap` |
| `s3-payment-result-success` نتیجه پرداخت: موفق | P05 | `/payment/result?status=success` |
| `s3-payment-result-failed` نتیجه پرداخت: ناموفق | P05 | `/payment/result?status=failed` |
| `s3-payment-result-unknown` نتیجه پرداخت: نامشخص | P05 | `/payment/result?status=unknown` |
| `s3-payment-result-canceled` نتیجه پرداخت: لغو شد | P05 | `/payment/result?status=canceled` |
| `s3-order-detail` جزئیات سفارش | C02 | `/account/orders/:orderId` |
| `s4-home` صفحه اصلی | P01 | `/` |
| `s4-blog` بلاگ | P06 | `/blog` |
| `s4-article` مقاله | P07 | `/blog/:articleSlug` |
| `s4-contact` تماس با ما | P08 | `/contact` |
| `s4-not-found` صفحه پیدا نشد | - | `/404` |
| `s4-account-orders` پنل: سفارش‌ها | C01 | `/account/orders` |
| `s4-account-verification` پنل: احراز هویت | C03 | `/account/verification` |
| `s4-account-wallet` پنل: کیف پول | C04 | `/account/wallet` |
| `s4-account-support` پنل: پشتیبانی | C05 | `/account/support` |
| `s4-account-support-chat` پنل: گفت‌وگو | C05 | `/account/support/:ticketId` |
| `s4-account-profile` پنل: اطلاعات حساب | C06 | `/account/profile` |
| `s5-admin-dashboard` داشبورد | - | `/admin` |
| `s5-admin-orders` سفارش‌ها | A01, A02 | `/admin/orders` |
| `s5-admin-order-detail` جزئیات سفارش | A02, A11 | `/admin/orders/:orderId` |
| `s5-admin-products` بازی‌ها و بسته‌ها | A03, A04 | `/admin/products` |
| `s5-admin-customers` مشتریان | A07 | `/admin/customers` |
| `s5-admin-verification` بررسی احراز | A08 | `/admin/verification` |
| `s5-admin-tickets` تیکت‌ها | A12 | `/admin/tickets` |
| `s5-admin-banners` بنرها | A13 | `/admin/content/banners` |
| `s5-admin-texts-sms` متن‌ها و پیامک‌ها | A13, A16 | `/admin/content/texts` |
| `s5-admin-limits-levels` سقف‌ها و سطح احراز | A09 | `/admin/settings/limits` |
| `s5-admin-staff` همکاران و دسترسی | A15 | `/admin/settings/staff` |
| `s5-admin-rates` نرخ و سود | A05 | `/admin/rates` |
| `s5-admin-discounts` تخفیف‌ها | A06 | `/admin/discounts` |
| `s5-admin-wallet` کیف پول و تراکنش‌ها | A11 | `/admin/wallet` |
| `s5-admin-no-access` بدون دسترسی (همکار) | A15 | `/admin/(any page without permission)` |
| `s5-admin-legacy-import` ورود پروفایل‌های قدیمی | A10 | `/admin/customers/import` |
| `s5-admin-blog-editor` ویرایش مقاله | A14 | `/admin/content/blog/:articleSlug` |
| `s5-admin-modules` ماژول‌ها | A16 | `/admin/settings/modules` |

Not designed yet (build from existing patterns, then send to design review): see `specs/open-items.md` (wallet top-up result, undrawn empty/loading/error states).

## Folder map

```
bixy-design/
  CLAUDE.md                 this file
  README.fa.md              Persian overview for the team
  index.html                open in a browser: every screen and component, light and dark
  design-system/            README.md, tokens/, components/ (bundle + READMEs + previews), fonts/, assets/, reference/
  pages/                    pages.json, reference/*.png, source/stage2..5/*.dc.html
  specs/                    business-rules.md, open-items.md, decisions.md, requirements/
  qa/                       QA-PLAN.fa.md, run.mjs, config.json, routes.json, waivers.json, checklist.csv, report/
  claude/                   commands, agent and hook installed into .claude/ by tools/install-claude.mjs
  tools/                    install-claude.mjs
```
