# BIXY-02 stage notes (from the QA fix pack 2026-12-12)

Catalog work that the fix pack built as UI only, so BIXY-02 picks up the backend part.

## As built in BIXY-02 (2026-12-15)

Contracts: `docs/bixy-02-contracts.md`. Decisions: `DECISIONS.md` rows of 2026-12-15.

- Done on the API: search (S-02, server folding), games directory and categories (S-03, same slugs), game page,
  home categories and games, `/admin/products` (game form, «فروش» switch, «نمایش در فروشگاه», field add/edit/delete
  and order, «پیش‌نمایش»), the package form (`PackageFormPage:ذخیره بسته`), new pages `/admin/packages/:id`
  (compliance, batches, codes) and `/admin/suppliers`. API paths differ from the sketches below: fields are
  `/api/admin/fields/:id`, the order is `PUT /api/admin/products/:gameId/field-order`.
- Still `notConnected` / fixtures only (DECISIONS item 4 not ticked): `ProductsPage:upload`, `PackageFormPage:upload`
  (image upload + AVIF/WebP pipeline), banners, blog list/editor, texts, home picks, game page content and SEO editor
  (V-06 body and FAQ JSON-LD), contact values, saved game IDs (F-UI-05). Store pages: per-page title/description/
  canonical only; prerender proposed for BIXY-07.
- The «رمز» field type is refused by the API (`FIELD_TYPE_BLOCKED`) until PRD-01; `?state=login` stays a fixture.

## Search (S-02)

- The header search and `/search?q=…` filter the sample catalog on the client (`apps/web/src/lib/catalog.ts`,
  `matchGames`: Latin name, Persian name and slug; ی/ي, ک/ك, case, spaces and ZWNJ folded).
- BIXY-02 replaces the client filter with server search over the published catalog (same folding, so «پابجی»,
  «پابجي» and «pubg» all find PUBG Mobile) and feeds `useCatalog()` from the API instead of the fixture.

## Games directory (S-03)

- `/games` (`GamesPage.vue`) shows the category tabs and the game grid from `useCatalog()`; `?category=<slug>` selects
  a tab. Slugs in the sample data: `mobile-games`, `pc-games`, `gift-cards`, `game-currency`. BIXY-02 serves the
  categories (with these slugs or a redirect) and the published games per category.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `ProductsPage:save`
- `ProductsPage:addGame` (F-UI-08 a form «بازی یا خدمت جدید» → «ساخت»)
- `PackageFormPage:ذخیره بسته`, `PackageFormPage:upload` (F-UI-08 b page `/admin/products/:gameId/packages/new`; «افزودن بسته» opens it)
- `ProductsPage:addField`, `ProductsPage:editField` (F-UI-08 c form «فیلد تازه» / «ویرایش فیلد …» → «ذخیره فیلد»)
- `ProductsPage:حذف فیلد` (F-UI-08, after its ConfirmDialog); field reorder is saved with `ProductsPage:save`
- `ProductsPage:upload`
- `ProductsPage:پیش‌نمایش`
- `BannersPage:save`
- `BannersPage:بنر جدید`
- `BannersPage:پیش‌نمایش`
- `BlogEditorPage:save`
- `BlogEditorPage:publish`
- `BlogEditorPage:پیش‌نمایش`
- `BlogEditorPage:تغییر کاور`
- `BlogEditorPage:<toolbar button label>` (تیتر، فهرست، پیوند، نکته; «جدول» was removed in D26)
- `BlogEditorPage:تصویر`: after the D26 image form validates (jpg/png/webp, ≤ 2 MB, alt text), upload via `POST /admin/media` and insert the image block
- `TextsSmsPage:save`
- `BlogPage:more`: mobile «نمایش بیشتر» (DS-07) appends the next page of articles (`?page=n+1`); hide it on the last page
- `TextsSmsPage:sendTest`
- `TextsSmsPage:ذخیره متن آماده` (F-UI-03 form «متن آماده‌ی جدید»; backend in BIXY-06.md)
- `ProfilePage:addId`, `ProfilePage:editId` (F-UI-05 form «افزودن آی‌دی» / «ویرایش آی‌دی» → «ذخیره آی‌دی»)
- `ProfilePage:removeId` (F-UI-05, after its ConfirmDialog «حذف آی‌دی {بازی}؟»)

## Design decisions (phase E, owner-approved 2026-12-13)

- D26: articles have an inline image block `{ type: 'image', src, alt, caption?, width, height }`. Upload accepts jpg, png or webp up to 2 MB (server re-checks type by content, size, and strips metadata); `alt` is required, `caption` optional. The API stores the image's pixel `width`/`height`, which the article page sets on the `<img>` (with `loading="lazy"`, `decoding="async"`) so nothing shifts. The editor toolbar has no «جدول».

## Client voice V-01: package pricing fields (catalog side)

The package record carries the V-01 pricing fields (`pricing_mode`, `usd_price`, `dollar_id`, `profit_percent`,
`profit_fixed_toman`, `fixed_price_toman`); BIXY-03 owns the formula and re-pricing (see `BIXY-03.md`). The admin
Products table shows «قیمت‌گذاری», «قیمت دلاری», «دلار», «سود» and «قیمت فروش (تومان)»; «ثابت» rows show «—».

## Client voice V-04: order-form field schema (2026-10-17 brief)

UI with fixtures only (`/admin/products` sample field «رمز اکانت»; game page `?state=login`). Nothing is collected or
stored until PRD-01 changes `IMPLEMENTATION_DECISIONS.md` line 22 and `Requirements.md` §1.2.

- A field schema per game, or per service when the game has services: type (`text | number | password | select`, shown
  as «متن», «عدد», «رمز», «انتخابی»), label, required («اجباری»), help, options (for «انتخابی»), package scope
  («برای بسته‌های»: «همه» or chosen packages), validation, and `sensitive: true` for «رمز».
- The game page renders the fields of the selected package: «رمز» as a password field (LTR, `autocomplete="off"`, reveal
  toggle «نمایش رمز» / «پنهان کردن رمز») under the notice «رمز فقط برای انجام همین سفارش استفاده می‌شود و بعد از انجام،
  از سیستم پاک می‌شود. بعد از واریز، رمز اکانت را عوض کنید.»; «انتخابی» as a Select (sample «نوع ورود به اکانت»:
  «گوگل» / «فیسبوک» / «توییتر» / «اپل»).
- The admin form is F-UI-08 (c).

## Client voice V-06: game page SEO text and search engines (2026-10-17 brief)

The game page ends with «درباره {نام بازی}»: rich text from the admin (F-UI-12 b), collapsed to 8 lines behind
«ادامه مطلب» / «بستن»; the full text stays in the DOM; no text → no section. The home page shows 7 to 8 games and a
click opens the game page (game → service → package), not the packages directly.

- Each game page needs its own `<title>` and meta description (admin fields), a canonical URL built from «نشانی صفحه»
  and FAQ JSON-LD from «پرسش‌های رایج».
- The SEO body is stored as sanitized rich text (h3, paragraphs, lists, links; no scripts, styles or raw HTML from the
  admin reaching the page). The sample uses blocks `p | h3 | ul`.
- Store pages (games, blog, articles) need server rendering or prerendering for search engines. Decide how in BIXY-02.
- Service step: SegmentedControl only for 2 or 3 services whose labels fit one line at 360 px; otherwise a RadioGroup
  (built; the rule is a character budget in `GamePage.vue`).

## Saved game IDs (F-UI-05, UI built in the QA fix pack phase F)

`/account/profile` (section «شناسه‌های بازی ذخیره‌شده»), review with `?fixture=design&open=add-id | remove-id`.

- `GET/POST /api/account/game-ids`, `PATCH/DELETE /api/account/game-ids/:id`, own rows only. Body { gameId, playerId }.
  The Select lists the games whose order form has a player-ID field; `playerId` is Latin (the form accepts
  `[A-Za-z0-9_-]{4,32}`; check the game's own pattern on the server). Unique per (customer, game, playerId); a
  sensible cap per customer (e.g. 20).
- Deleting a saved ID never changes past orders (they keep their own copy of the ID). The game page offers the
  saved IDs as one-tap choices (idsNote).

## Product forms (F-UI-08, UI built in the QA fix pack phase F)

Review: `/admin/products?fixture=design&open=game | field | field-choice`, `/admin/products/pubg/packages/new?fixture=design`
(`&state=sample` fills 325 یوسی: $4.99 × دلار پابجی + ۱۰٪ → «قیمت فروش امروز: ۴۴۴٬۶۰۹ تومان»).

- **Game or service** (Modal): `POST /api/admin/products` { nameFa, nameEn, category, active } needs `edit`; nameEn is
  the slug source (unique). Order fields are added afterwards (c), not in this form.
- **Package** (own page): `POST /api/admin/products/:gameId/packages` { amount, priceMode `usd` | `fixed`, usdCents,
  dollarId, profitPercentBp, profitFixedToman | priceToman, tag `none` | `bestseller` | `new`, note (≤ 2 words),
  image?, available }. Price fields and the live sale price belong to BIXY-03 (see BIXY-03.md); the browser preview is
  display only. Package images are admin-only (V-07).
- **Order field** (Modal): `POST/PUT/DELETE /api/admin/products/:gameId/fields[/:id]` { label, type `text` | `number`
  | `secret` | `choice`, required, help, packages `all` | [packageIds], options[] for `choice` }. `PUT
  /api/admin/products/:gameId` saves the field order (rows have up/down buttons). Deleting a field keeps the values
  stored on past orders. `secret` values follow the BIXY-05 rules (encrypted, assignee only, purged after the row is done).

## Admin article list (F-UI-11 / D17, UI built in the QA fix pack phase F)

`/admin/content/blog` (sidebar «بلاگ» now goes here, not to `/new`; review with `?fixture=design`, sample
`s5-admin-blog-list.ts`): DataTable «عنوان» (link to the editor), «دسته», «وضعیت» (StatusChip «پیش‌نویس» /
«زمان‌بندی‌شده» / «منتشرشده»), «تاریخ», delete IconButton → ConfirmDialog (`BlogListPage:حذف`). «مطلب جدید» opens
`/admin/content/blog/new`, which is now an empty editor (no sample article).

- `GET /api/admin/blog/articles?status=&page=` (needs `content`) returns slug, title, category, status, the date to
  show (draft: last save, scheduled: publish time, published: publish date) and the author.
- `DELETE /api/admin/blog/articles/:slug`: soft delete, the public URL answers 410 and leaves the sitemap; audited.
- `POST /api/admin/blog/articles` creates the draft on the first «ذخیره پیش‌نویس» of `/new` and returns its slug
  (then the editor URL changes to it).

## Admin content for home and game pages (F-UI-12 / D16, UI built in the QA fix pack phase F)

Entry: `/admin/content/texts` → tab «متن صفحه‌ها» (no new sidebar item, so the admin boards keep their pixels).

- **(a) Home picks** `/admin/content/home` (sample `s5-admin-home-picks.ts`, save `HomePicksPage:save`): «پرفروش‌ها»
  `auto` (by sales of the last 30 days; define the window and ties) or `manual` (ordered game list); «پیشنهاد ویژه» is
  always manual (scenario 8), an ordered list of packages or games with an optional chip. `GET/PUT
  /api/admin/content/home` needs `content`; the store's home reads the same data (hidden or unavailable games drop out).
- **(b) Game page content** `/admin/content/games/:gameSlug` (sample `s5-admin-game-content.ts`, from s2-game; save
  `GameContentPage:save`, toolbar `GameContentPage:<tool>`, image block `GameContentPage:تصویر`): «معرفی», «راهنمای
  خرید» (ordered steps), «پرسش‌های رایج» (ordered Q/A pairs), «سئو»: «نشانی صفحه» (slug, unique, Latin, a change keeps
  a 301 from the old slug), «عنوان صفحه در گوگل» (≤ 60), «توضیح متا» (≤ 160), «متن سئو» (sanitised rich text: p, h3,
  ul/li, links, image blocks; no tables), shown by V-06 at the end of the game page. `GET/PUT
  /api/admin/content/games/:slug`. The shared `components/SeoFields.vue` is also the blog editor's «سئو» card.
- **(c) Texts tabs**: «پرسش‌های رایج» (site FAQ: add, edit, delete through ConfirmDialog; ids `TextsSmsPage:ذخیره
  پرسش`, `TextsSmsPage:حذف پرسش`) and «متن صفحه‌ها» (fixed page texts with edit, `TextsSmsPage:ذخیره متن صفحه`, plus
  the links to (a) and (b)). `GET/POST/PUT/DELETE /api/admin/content/faq`, `GET/PUT /api/admin/content/pages/:key`.

## Home hero carousel (F-IMG-02, built in the QA fix pack phase F)

- The home carousel reads the «فعال» banners in panel order, each with its 4 images (desktop, desktop dark, mobile
  2:1, mobile 2:1 dark), eyebrow, title, description (desktop), button text and target (F-IMG-02). Sample: 7 slides
  in `s4-home.ts` = the 7 «فعال» rows of `s5-admin-banners.ts`; «گیفت‌کارت گوگل پلی» stays a draft until Google Play is
  on the store. Scheduled banners join on their start date (server time, Asia/Tehran), leave on their end date.
- The admin banner targets now include the pages of Call of Duty Mobile, Clash Royale, Brawl Stars, Steam and Google
  Play; a target of a hidden or unavailable game must not be selectable for an active banner.

## Store images (F-IMG-03, owner decision 2026-12-13; file origins in `docs/site-images.md`)

- The store's game image is the admin's «آیکون ۱:۱» upload. If it is empty, use «کاور ۲٫۵:۱», then
  `Banners/game-placeholder.png`, then the initial letter.
- Each game keeps an artwork-permission status (`Requirements.md` line 68, "logo/artwork permissions"). Publisher art
  appears in production only when that status is recorded.
- Never present the store as an official or authorised seller (`Requirements.md` line 73).
- The home carousel reads the «فعال» banners in panel order, each with its 4 images, eyebrow, title, button and target
  (F-IMG-02).
- Uploaded images go through the same weight rules as the design art (G-01, `scripts/optimize-images.mjs`): on upload,
  store AVIF and WebP at 1x and 2x of the largest box plus one small PNG fallback, and the master's width/height.
  Boxes: game icon 208/352 px, banners 1280/1920 (desktop) and 800/1200 (mobile), article covers 800/960, package
  images 40/80. Serve them with long cache headers; the page renders them through `ds/_Picture.vue` / `imageSet()`.
- Package images appear only in the admin, because the store's package picker is a list (V-07). `Currency/` holds the
  designer's set for each game, tiers 1 to 4. Admins upload them per package.
