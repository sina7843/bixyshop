# BIXY-02 stage notes (from the QA fix pack 2026-12-12)

Catalog work that the fix pack built as UI only, so BIXY-02 picks up the backend part.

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
- `ProductsPage:addGame`
- `ProductsPage:addPack`
- `ProductsPage:addField`
- `ProductsPage:editField`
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
