# BixyShop business rules for implementation

Condensed from `requirements/project-requirements.fa.md` (§ numbers below) and the design decisions. When this file and the requirements disagree on behaviour, the requirements win; tell the team lead. Persian strings are the exact UI copy.

**Updated 2026-12-13** with the owner's decisions and the client's voice brief (`audio_2026-10-17_18-11-53`). Rules taken from the voice brief are marked **client voice**. The owner's decisions of 2026-12-13 are listed in `decisions.md`. Both win over the requirements. Where they conflict with the repo's `Requirements.md` or `IMPLEMENTATION_DECISIONS.md`, the team lead updates those files first; until then, build the UI only.

Status words: **firm** = confirmed by the client. **client voice** = from the client's own voice brief, firm. **proposal** = design/behaviour proposal, build it but keep it easy to change. **tech** = waits for technical confirmation (`requirements/technical-confirmations.fa.md`), build a flexible structure and label it.

## Scope (§2)
- Firm pages: home, game page, cart and payment, payment result, blog, article, contact, login (OTP), customer panel, shared admin/colleague panel.
- Removed: standalone product page, «محبوب‌ها», news, re-order. Later phases: physical goods (with account addresses; client voice: "some day"), Bixy coin. Not in this version: automatic delivery, independent sellers.
- «درباره ما», «قوانین», «حریم خصوصی» are not confirmed; do not add footer links for them yet.
- Referral and loyalty: an on/off switch in admin (screen `s5-admin-modules`), default off, no customer-facing UI while off. Loyalty level is not the verification level and does not touch the wallet.

## Store structure (§3)
- Admin defines game categories, games, service categories and packages. Some games have packages directly; others need a service choice first (SegmentedControl shown only then, for 2 or 3 short labels; otherwise a plain RadioGroup).
- Every game has its own page; clicking a game never jumps straight to a product. The home page shows the main games (the client expects 7 to 8) (client voice).
- Packages are a compact list (PackagePicker `layout="list"`), never a dropdown and never cards (client voice). Selecting a package opens only that package's form.
- Each game page ends with a long SEO text about the game, collapsed to 8 lines with «ادامه مطلب» / «بستن»; the full text stays in the page source. Admin edits it with the page's own title, meta description and URL slug (client voice).
- «پیشنهاد ویژه» is manual only; a discount alone never puts a product there. Best sellers: manual or automatic (packages fulfilled in the last 30 days); manual choice wins.
- Game intro, guide, FAQ, SEO text, banners and articles are editable in admin (A13, A14).

## Purchase path (§4)
- Path: game → service (if needed) → package → that package's form → add to cart → login → required verification → payment → payment confirmed → manual delivery queue.
- One cart row per package + destination account. Two identical packages for two IDs are two rows. Adding a package never copies or overwrites another row's account data.
- Fields of each package's form are set by admin (firm), per game or per service, and each field can be limited to some packages. Field types: «متن», «عدد», «رمز», «انتخابی» (client voice: e.g. account password and login type for login-delivery packages). Validation rules, conditional display beyond the package scope, and file fields are **tech**.
- Sensitive fields («رمز»), client voice + owner 2026-12-13:
  - encrypted at rest; masked everywhere as «••••••»;
  - visible only to the row's assignee while the row is «در حال انجام»; every reveal is logged (who, when, row);
  - purged when the row is «واریز شد», refunded or canceled;
  - never in logs, SMS, chat, exports, analytics or error reports;
  - the customer sees: «رمز فقط برای انجام همین سفارش استفاده می‌شود و بعد از انجام، از سیستم پاک می‌شود. بعد از واریز، رمز اکانت را عوض کنید.»
  - email OTPs and recovery codes are never asked for or stored.
- Browsing and cart work before login; login happens on checkout; the cart survives login, verification waits and verification fixes (proposal).
- After an order is placed the customer cannot edit or cancel it; only a support request, which never changes order data, money or assignee by itself.

## Login and verification (§5)
- Login = mobile number + OTP only. It is not a verification level. The code has **6 digits** (owner 2026-12-13); expiry and resend wait come from technical settings.
- The account mobile number can never be changed by anyone (customer, support, admin). Show it read-only.
- Verification belongs to the site buyer, not to the game accounts. Each customer has a verification profile in the account menu (client voice).
- Admin sets per level: name, requirements, guide, review method, **per-purchase cap** and **cumulative account cap**. The design shows two levels («سطح ۱», «سطح ۲»), all values are samples.
- Three independent triggers: (a) the current cart total ≥ per-purchase cap; (b) recorded purchases + current cart ≥ account cap; (c) «احراز برای همه‌ی خریدها» with a required level, i.e. verification before the first payment of any amount (client voice). Any one is enough; several can be active together; the highest required level wins.
- Verification must be approved **before payment starts**; wallet or mixed payment never bypasses it. After approval the customer returns to the same cart.
- Review method per level: «سرویس خودکار» or «بررسی دستی همکار». Automatic checks go through a verification provider behind an adapter; the client's first choice is Zohal (زحل) (client voice), with Finnotech or api.ir as alternatives. The provider contract and the exact checks per level are **tech**.
- Statuses (proposal): تکمیل‌نشده، در انتظار بررسی، نیازمند اصلاح، تأییدشده، ردشده. A provider outage is shown separately and never as a rejection («این خطا به معنی رد هویت شما نیست»); an outage never auto-approves. During an outage the admin's choice applies: «رفتن به صف بررسی دستی» (default) or «منتظر ماندن تا برگشت سرویس».
- The cumulative total is not reduced by refunds or failed deliveries. It increases once per real confirmed payment (proposal; the base amount is **tech**).

## Prices (§6)
- Each package is priced «از دلار» or «ثابت» (owner 2026-12-13).
- «از دلار» (client voice): sale price = USD price of the package × the package's dollar × (1 + percent/100) + fixed profit. Percent and fixed profit are set **per package**, either one or both. Percent first, then the fixed profit, as written. Example: $4.99 × ۹۰٬۰۰۰ = ۴۴۹٬۱۰۰ → × 1.08 = ۴۸۵٬۰۲۸ → + ۵٬۰۰۰ = **۴۹۰٬۰۲۸ تومان**.
- «ثابت»: a manual toman price (passes, gift cards). It does not depend on any dollar and keeps selling when the rate service is down.
- Dollars (client voice): several named dollars, e.g. «دلار عمومی» and a cheaper «دلار پابجی» (PUBG UC is bought at a discount). Each is manual (the admin types today's value every morning) or live (rate service). A package uses one dollar; packages of one game may use different dollars. Changing a dollar re-prices all its packages at once and is logged (who, old, new, time, package count).
- A manual dollar not updated today shows «امروز به‌روز نشده» on the Rates screen; it never stops sales.
- **Never round prices.** Steps are calculated in decimals and the result is a whole toman; no rounding to 100 or 1,000. `Bixy.formatToman` prints the exact value.
- Cart prices are live until payment starts; changes are shown clearly (CartRow `priceChanged`). Amount and required level are re-checked right before payment. A paid order keeps its amount.
- If a live dollar's source fails (20 minutes without an answer) or the price is invalid, the package cannot be sold (PackagePicker `disabled`, «قیمت این بسته فعلاً در دسترس نیست.»).
- The order of profit and discount is an admin setting («ترتیب سود و تخفیف»).
- Discount codes: fixed or percent, expiry, usage count, minimum purchase, game/package limits, allowed on discounted products or not. Every rejection states the exact reason (CouponField).

## Orders and colleague queue (§7)
- One cart = one order and one payment; every row is an independent delivery.
- Four independent dimensions everywhere in admin: payment (PaymentChip), verification (VerificationChip), fulfilment (FulfillmentChip), assignee. None hides another.
- «پرداخت تأیید شده» shows in the order summary **and next to every row** (customer and admin). It means one shared payment, not several charges.
- «برداشتن» (claim): the claimer's name is saved at once and the row becomes «در حال انجام». If two colleagues claim at the same time only one wins; the other sees the new state (QueueCard `taken`). Claimed or done rows cannot be claimed again; double clicks and stale pages must not allow it (server-side lock).
- «واریز شد» = the service was delivered in the game. Completing one row never completes another; the order can be «بخشی انجام شده».
- Normal status changes by the row's assignee and permitted admins; transfer of assignee and return-to-queue are explicit actions with person, time and reason logged (proposal). No duplicate fulfilment or refund.
- An order whose whole amount was refunded is listed under «انجام‌شده» with the chip «برگشت وجه شد» (owner 2026-12-13).

## Wallet and payment (§8)
- Wallet: top-up, purchase, refunds. **No bank withdrawal, ever.**
- Payment by wallet, gateway, or both. Mixed payment shows order total, wallet share and gateway remainder.
- Payment badge and queue entry only after the whole amount is confirmed. A failed or cancelled remainder never permanently deducts the wallet; retries, duplicate gateway callbacks and refreshes never deduct twice. An unknown result is investigated, never faked as success or failure (ResultState `unknown`).
- A row refund returns that row's amount **to the wallet** (owner 2026-12-13) and does not re-open the row for delivery or cancel other rows.
- Manual adjustment (owner 2026-12-13): staff with «مالی» can increase or decrease a customer's wallet with a required reason, after a confirm dialog. Each adjustment is a wallet transaction with staff name, time, reason, amount and the balance after it. A decrease cannot exceed the balance. The customer's history shows «اصلاح کیف پول» and the amount.

## Panels and permissions (§9)
- Customer panel: orders (with row details), verification, wallet, support, account. No re-order, no number change, no direct edit or cancel.
- Admin and colleagues share one panel. The main admin opens or closes each permission for colleagues: view, edit, fulfil orders, change assignee, finance, rates, verification, content, settings. Hidden buttons are not security: the server must reject unpermitted actions. A colleague without access sees the no-access state (s5-admin-no-access).

## Support and notifications (§10)
- Live chat is the main support channel, for guests and members, on every store page (client voice). It runs on a chat provider behind an adapter. Staff answer from the provider's phone app or the web and get a notification for every new chat. Offline messages become tickets.
- Tickets stay for requests about a specific order/row and outside working hours. Tickets have **no** images or files. Attachments in chat are off.
- Requests link to the order number and, when relevant, the row.
- SMS events are configured in admin, each on/off: order placed, order statuses, delivered («واریز شد»)/sent, verification needs fixing/rejected. Turning SMS off never removes the in-panel status. OTP is separate from order SMS. In multi-account orders the message names the row/package delivered.
- SMS texts are entered by management after launch (the design shows editable samples with variables like {شماره سفارش}).

## Legacy profiles (§11)
- Manual entry and Excel/JSON import of old WordPress profiles, with column and level mapping, preview, duplicate and invalid-row report (A10, screen `s5-admin-legacy-import`). Imported verification levels are recorded only after an admin confirms them, with that admin's name in history. Existing account numbers are never changed. Orders, wallet credit, purchase history, products and articles are **not** migrated. File structure and level mapping are **tech**.

## UI rules that are behaviour (design system)
- One orange primary action per view (exception: «برداشتن» on every free row of the colleague queue).
- Prices: Persian digits, «٬», «تومان». IDs, order/row numbers, phones, codes, package amounts and USD prices (`$4.99`): Latin digits, LTR.
- Status = text + icon, never colour only. Neutral verification states («احراز لازم نیست», «احرازنشده») are never red.
- Irreversible or money actions (refund, manual wallet adjustment, delete, block, return to queue, legacy level) go through ConfirmDialog.
- Copy: no «لطفاً», «با موفقیت», «!», «تحویل فوری», real rates or real caps in marketing text.
- Images: only the delivered assets (owner decision 2026-12-13).
  - The game image is the publisher's official store icon (`Games/<slug>-store-icon.png`). No other official logos.
  - Currency images are our own art in each game's currency style (`Currency/`). Management uploads them per package in admin (Products screen), and they show only there.
  - Publisher icons are the publishers' property. They need the owner's legal sign-off and a recorded artwork permission per game before production. The store never presents itself as an official or authorised seller.

## Acceptance scenarios (§12), test each end to end
1. Two identical packages for two IDs in one payment → admin sees two rows, one shared payment, clear tags.
2. Two colleagues claim the same row at once → one assignee, the other cannot fulfil it.
3. Several packages under the cap sum to the cap → payment cannot start until the needed level is approved; a later refund does not lower the history.
4. Mixed payment fails or the gateway answers twice → wallet, verification history and order confirmation are not recorded twice.
5. Two dollars on one game's packages → changing one re-prices only its packages, with no rounding; «ثابت» packages do not move.
6. The customer cannot edit a placed order's destination account; nobody can change the account mobile number; a support request does not change the order by itself.
7. A verification outage never creates a rejection or a payment permission.
8. «پیشنهاد ویژه» comes only from manual choice; referral/loyalty off shows nothing half-built.
9. With «احراز برای همه‌ی خریدها» on, a first purchase of any amount cannot start payment before the required level is approved.
10. A «رمز» value is visible only to the row's assignee while the row is «در حال انجام», every reveal is logged, and the value is gone after «واریز شد».
