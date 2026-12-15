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
- `TextsSmsPage:متن جدید`
- `ProfilePage:addId`
- `ProfilePage:editId`
- `ProfilePage:removeId`

## Design decisions (phase E, owner-approved 2026-12-13)

- D26: articles have an inline image block `{ type: 'image', src, alt, caption?, width, height }`. Upload accepts jpg, png or webp up to 2 MB (server re-checks type by content, size, and strips metadata); `alt` is required, `caption` optional. The API stores the image's pixel `width`/`height`, which the article page sets on the `<img>` (with `loading="lazy"`, `decoding="async"`) so nothing shifts. The editor toolbar has no «جدول».

## Client voice V-01: package pricing fields (catalog side)

The package record carries the V-01 pricing fields (`pricing_mode`, `usd_price`, `dollar_id`, `profit_percent`,
`profit_fixed_toman`, `fixed_price_toman`); BIXY-03 owns the formula and re-pricing (see `BIXY-03.md`). The admin
Products table shows «قیمت‌گذاری», «قیمت دلاری», «دلار», «سود» and «قیمت فروش (تومان)»; «ثابت» rows show «—».
