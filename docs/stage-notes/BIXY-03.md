# BIXY-03 stage notes (from the QA fix pack 2026-12-12)

Pricing work that the fix pack found but did not build, so BIXY-03 picks it up.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `RatesPage:save`
- `RatesPage:refresh`
- `RatesPage:گروه جدید`
- `DiscountsPage:create`

## Design decisions (phase E, owner-approved 2026-12-13)

- D2: when the rate service fails, packages whose dollar is live **can't be sold** (manual dollars and «ثابت» packages keep selling). PackagePicker shows those packages `disabled` with the reason «قیمت این بسته فعلاً در دسترس نیست.» The dashboard notice and the rates log already use the stopped-sale copy (sample data).
- D12: a discount code has a scope («همه بازی‌ها» / «بازی‌های انتخابی» / «بسته‌های انتخابی», with a game or package picker for the last two; `scope`, `gameIds[]`, `packageIds[]`) and a stacking flag «روی بسته‌های تخفیف‌دار هم اعمال شود» (`stackOnSale`, default off: packages already on sale are skipped). The server applies both when it prices the cart; the order of profit and discount follows the rates setting «ترتیب سود و تخفیف» (D31).
