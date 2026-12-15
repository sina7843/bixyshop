# BIXY-03 stage notes (from the QA fix pack 2026-12-12)

Pricing work that the fix pack found but did not build, so BIXY-03 picks it up.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `RatesPage:save`
- `RatesPage:refresh`
- `RatesPage:دلار تازه` (F-UI-02 a, was «گروه جدید»)
- `RatesPage:ویرایش نرخ` (F-UI-02 b)
- `DiscountsPage:create`

## Design decisions (phase E, owner-approved 2026-12-13)

- D2: when the rate service fails, packages whose dollar is live **can't be sold** (manual dollars and «ثابت» packages keep selling). PackagePicker shows those packages `disabled` with the reason «قیمت این بسته فعلاً در دسترس نیست.» The dashboard notice and the rates log already use the stopped-sale copy (sample data).
- D12: a discount code has a scope («همه بازی‌ها» / «بازی‌های انتخابی» / «بسته‌های انتخابی», with a game or package picker for the last two; `scope`, `gameIds[]`, `packageIds[]`) and a stacking flag «روی بسته‌های تخفیف‌دار هم اعمال شود» (`stackOnSale`, default off: packages already on sale are skipped). The server applies both when it prices the cart; the order of profit and discount follows the rates setting «ترتیب سود و تخفیف» (D31).

## Client voice V-01: named dollars and profit per package (2026-10-17 brief)

The UI is built with sample data (`/admin/rates`, `/admin/products`); this stage builds the backend.

- Data:
  - dollar: name, toman value, mode `manual | live`, changed by and at, history;
  - package: `pricing_mode` (`from_dollar | fixed`), `usd_price` (2 decimals), `dollar_id`, `profit_percent` (≥ 0),
    `profit_fixed_toman` (integer ≥ 0) and `fixed_price_toman`.
- Formula: `sale price = USD price × dollar × (1 + percent/100) + fixed profit`. Decimal steps, the result is a whole
  toman rounded half up; no other rounding (no 100 or 1,000 steps). Store IRR as integers
  (`IMPLEMENTATION_DECISIONS.md` line 14), so a whole toman is a multiple of 10 IRR. Apply the percent first, then the
  fixed profit, exactly as the formula reads. «ترتیب سود و تخفیف» decides whether the discount comes before the profit.
  Example: $4.99 × ۹۰٬۰۰۰ = ۴۴۹٬۱۰۰ → × 1.08 = ۴۸۵٬۰۲۸ → + ۵٬۰۰۰ = ۴۹۰٬۰۲۸ تومان.
- «ثابت» packages (D13): manual toman price, no dollar and no profit; they keep selling when the rate service is down.
- Changing a dollar re-prices all its packages in one transaction and logs a history row: who, old value, new value,
  time and package count.
- Paid orders keep their price. Carts re-check the price before payment (business-rules §6).
- A live dollar whose source fails for 20 minutes stops its packages from selling (D2). Manual dollars and «ثابت»
  packages keep selling. A manual dollar not changed since midnight shows «امروز به‌روز نشده» and never stops sales.
- Permissions, enforced on the server: «نرخ‌ها» edits dollars; «ویرایش» edits packages and their profit.
- Preview: `GET /admin/rates/preview?package=` returns the rows and the sale price; the browser does no money maths.
- Conflicts with `Requirements.md` §1.1 and §6.1–6.3 (one daily rate, `BULK_COST`, rounding increment, per-SKU
  margin): PRD-01, see `docs/stage-notes/README.md` → "Client voice overrides (2026-10-17)". Don't build this until the
  lead has edited the PRD.
