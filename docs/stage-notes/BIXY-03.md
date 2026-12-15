# BIXY-03 stage notes (from the QA fix pack 2026-12-12)

Pricing work that the fix pack found but did not build, so BIXY-03 picks it up.

**Status 2026-12-15: accepted with mocks and merged into `main`** (review fixes in `IMPLEMENTATION_STATUS.md`). Built as recorded in `docs/bixy-03-contracts.md`. Wired: «دلار تازه» → «ساخت دلار», «ویرایش نرخ» → «ذخیره نرخ» (with the server preview), the package form's dollars and server preview. `RatesPage:save` and `RatesPage:refresh` explain that a rate service and the profit/discount order are not built; `DiscountsPage:create` stays not connected (discounts not in this stage, `DECISIONS.md`). Conflicts below are resolved additively (`DECISIONS.md` 2026-12-15, BIXY-03); PRD-01 is still open.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `RatesPage:save`
- `RatesPage:refresh`
- `RatesPage:ساخت دلار` (F-UI-02 a new-dollar form)
- `RatesPage:ذخیره نرخ` (F-UI-02 b edit-rate form)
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

## Dollar forms (F-UI-02, UI built in the QA fix pack phase F)

`/admin/rates`, review with `?fixture=design&open=dollar | rate`.

- **New dollar** («دلار تازه» → «ساخت دلار»): «نام دلار» (unique), «روش به‌روزرسانی» `manual` | `service`, and for
  manual «نرخ امروز (تومان)» (whole toman, > 0, no rounding). `POST /api/admin/rates/dollars` { name, method,
  rateToman? } needs `rates`; audited (`rates.dollar.create`). A `service` dollar needs the rate-service source to be
  chosen (which feed, which field); until then only manual dollars can be saved.
- **Edit rate** («ویرایش نرخ» → «ذخیره نرخ»): `PUT /api/admin/rates/dollars/:id` { rateToman }. The modal is the
  confirm step («با ذخیره، قیمت {n} بسته‌ی وابسته عوض می‌شود.», n = linked packages from the server). One
  transaction writes the rate history row (who, when, old → new), re-prices every linked package and audits
  `rates.dollar.update`; carts keep their quoted price until it expires (BIXY-03 quote rules).

## Package price form (F-UI-08 b, UI built in the QA fix pack phase F)

`/admin/products/:gameId/packages/new`: «روش قیمت» «از دلار» (USD price with 2 decimals, a named dollar, «درصد سود»,
«سود ثابت (تومان)») or «ثابت» («قیمت فروش (تومان)»). The live line «قیمت فروش امروز: … تومان» is computed in the
browser in exact integers for display only (`PackageFormPage.vue`, `ponytail:` comment); a non-whole result shows «قیمت
فروش امروز بعد از ذخیره حساب می‌شود.» and is never rounded. Replace it with a server preview (`POST
/api/admin/pricing/preview` { usdCents, dollarId, profitPercentBp, profitFixedToman }) that uses the same code as the
stored price, and decide the rule for non-whole results (PRD-01: the PRD's rounding increment vs. the client's «no
rounding»).
