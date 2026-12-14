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
