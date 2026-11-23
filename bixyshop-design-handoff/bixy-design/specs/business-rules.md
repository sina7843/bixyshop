# BixyShop business rules for implementation

Condensed from `requirements/project-requirements.fa.md` (§ numbers below) and the design decisions. When this file and the requirements disagree on behaviour, the requirements win; tell the team lead. Persian strings are the exact UI copy.

Status words: **firm** = confirmed by the client. **proposal** = design/behaviour proposal, build it but keep it easy to change. **tech** = waits for technical confirmation (`requirements/technical-confirmations.fa.md`), build a flexible structure and label it.

## Scope (§2)
- Firm pages: home, game page, cart and payment, payment result, blog, article, contact, login (OTP), customer panel, shared admin/colleague panel.
- Removed: standalone product page, «محبوب‌ها», news, re-order. Later phases: physical goods, Bixy coin. Not in this version: automatic delivery, independent sellers.
- «درباره ما», «قوانین», «حریم خصوصی» are not confirmed; do not add footer links for them yet.
- Referral and loyalty: an on/off switch in admin (screen `s5-admin-modules`), default off, no customer-facing UI while off. Loyalty level is not the verification level and does not touch the wallet.

## Store structure (§3)
- Admin defines game categories, games, service categories and packages. Some games have packages directly; others need a service choice first (SegmentedControl shown only then).
- Packages are a compact list (PackagePicker), never a dropdown and never large cards. Selecting a package opens only that package's form.
- «پیشنهاد ویژه» is manual only; a discount alone never puts a product there. Best sellers: manual or automatic (packages fulfilled in the last 30 days); manual choice wins.
- Game intro, guide, FAQ, banners and articles are editable in admin (A13, A14).

## Purchase path (§4)
- Path: game → service (if needed) → package → that package's form → add to cart → login → required verification → payment → payment confirmed → manual delivery queue.
- One cart row per package + destination account. Two identical packages for two IDs are two rows. Adding a package never copies or overwrites another row's account data.
- Fields of each package's form are set by admin (firm); exact field types, validation, conditional display, sensitive data and file fields are **tech**.
- Browsing and cart work before login; login happens on checkout; the cart survives login, verification waits and verification fixes (proposal).
- After an order is placed the customer cannot edit or cancel it; only a support request, which never changes order data, money or assignee by itself.

## Login and verification (§5)
- Login = mobile number + OTP only. It is not a verification level. OTP length/timeouts come from technical settings (design shows 5 digits as a sample).
- The account mobile number can never be changed by anyone (customer, support, admin). Show it read-only.
- Verification belongs to the site buyer, not to the game accounts.
- Admin sets per level: name, requirements, guide, review method, **per-purchase cap** and **cumulative account cap**. The design shows two levels («سطح ۱», «سطح ۲»), all values are samples.
- Two independent triggers: (a) the current cart total ≥ per-purchase cap; (b) recorded purchases + current cart ≥ account cap. Either one is enough; both can be active together; if they need different levels, the higher level wins.
- Verification must be approved **before payment starts**; wallet or mixed payment never bypasses it. After approval the customer returns to the same cart.
- Statuses (proposal): تکمیل‌نشده، در انتظار بررسی، نیازمند اصلاح، تأییدشده، ردشده. A provider outage is shown separately and never as a rejection («این خطا به معنی رد هویت شما نیست»); an outage never auto-approves. Alternative method during outage is **tech**.
- The cumulative total is not reduced by refunds or failed deliveries. It increases once per real confirmed payment (proposal; the base amount is **tech**).

## Prices (§6)
- Toman cost = USD price × rate of the package's rate group. Proposed sale price = cost × (1 + percent/100) + fixed profit (order of operations is **tech**; the admin Rates screen shows the sample 325 × 1,175 + 8% − 425 = 412,000).
- **Never round prices.** `Bixy.formatToman` prints the exact value.
- Several rate groups, each manual or live. Packages of one game may use different groups. Changing a group re-prices all linked packages.
- Cart prices are live until payment starts; changes are shown clearly (CartRow `priceChanged`). Amount and required level are re-checked right before payment. A paid order keeps its amount.
- If the rate source fails or the price is invalid, the package cannot be sold (PackagePicker `disabled`).
- Discount codes: fixed or percent, expiry, usage count, minimum purchase, game/package limits, allowed on discounted products or not. Every rejection states the exact reason (CouponField).

## Orders and colleague queue (§7)
- One cart = one order and one payment; every row is an independent delivery.
- Four independent dimensions everywhere in admin: payment (PaymentChip), verification (VerificationChip), fulfilment (FulfillmentChip), assignee. None hides another.
- «پرداخت تأیید شده» shows in the order summary **and next to every row** (customer and admin). It means one shared payment, not several charges.
- «برداشتن» (claim): the claimer's name is saved at once and the row becomes «در حال انجام». If two colleagues claim at the same time only one wins; the other sees the new state (QueueCard `taken`). Claimed or done rows cannot be claimed again; double clicks and stale pages must not allow it (server-side lock).
- «واریز شد» = the service was delivered in the game. Completing one row never completes another; the order can be «بخشی انجام شده».
- Normal status changes by the row's assignee and permitted admins; transfer of assignee and return-to-queue are explicit actions with person, time and reason logged (proposal). No duplicate fulfilment or refund.

## Wallet and payment (§8)
- Wallet: top-up, purchase, refunds. **No bank withdrawal, ever.**
- Payment by wallet, gateway, or both. Mixed payment shows order total, wallet share and gateway remainder.
- Payment badge and queue entry only after the whole amount is confirmed. A failed or cancelled remainder never permanently deducts the wallet; retries, duplicate gateway callbacks and refreshes never deduct twice. An unknown result is investigated, never faked as success or failure (ResultState `unknown`).
- A row refund returns that row's amount to the wallet and does not re-open the row for delivery or cancel other rows.

## Panels and permissions (§9)
- Customer panel: orders (with row details), verification, wallet, support, account. No re-order, no number change, no direct edit or cancel.
- Admin and colleagues share one panel. The main admin opens or closes each permission for colleagues: view, edit, fulfil orders, change assignee, finance, rates, verification, content, settings. Hidden buttons are not security: the server must reject unpermitted actions. A colleague without access sees the no-access state (s5-admin-no-access).

## Support and notifications (§10)
- Chat for guests and members. Tickets have **no** images or files. Attachments in chat are undecided: do not add them.
- Requests link to the order number and, when relevant, the row.
- SMS events are configured in admin, each on/off: order placed, order statuses, delivered («واریز شد»)/sent, verification needs fixing/rejected. Turning SMS off never removes the in-panel status. OTP is separate from order SMS. In multi-account orders the message names the row/package delivered.
- SMS texts are entered by management after launch (the design shows editable samples with variables like {شماره سفارش}).

## Legacy profiles (§11)
- Manual entry and Excel/JSON import of old WordPress profiles, with column and level mapping, preview, duplicate and invalid-row report (A10, screen `s5-admin-legacy-import`). Imported verification levels are recorded only after an admin confirms them, with that admin's name in history. Existing account numbers are never changed. Orders, wallet credit, purchase history, products and articles are **not** migrated. File structure and level mapping are **tech**.

## UI rules that are behaviour (design system)
- One orange primary action per view (exception: «برداشتن» on every free row of the colleague queue).
- Prices: Persian digits, «٬», «تومان». IDs, order/row numbers, phones, codes, package amounts: Latin digits, LTR.
- Status = text + icon, never colour only. Neutral verification states («احراز لازم نیست», «احرازنشده») are never red.
- Copy: no «لطفاً», «با موفقیت», «!», «تحویل فوری», real rates or real caps in marketing text.
- Images: only the delivered assets; no official game currency icons or game logos. Management may add currency images later through the package image slot in admin (Products screen).

## Acceptance scenarios (§12), test each end to end
1. Two identical packages for two IDs in one payment → admin sees two rows, one shared payment, clear tags.
2. Two colleagues claim the same row at once → one assignee, the other cannot fulfil it.
3. Several packages under the cap sum to the cap → payment cannot start until the needed level is approved; a later refund does not lower the history.
4. Mixed payment fails or the gateway answers twice → wallet, verification history and order confirmation are not recorded twice.
5. Two rate groups on one game's packages → changing one re-prices only its packages, with no rounding.
6. The customer cannot edit a placed order's destination account; nobody can change the account mobile number; a support request does not change the order by itself.
7. A verification outage never creates a rejection or a payment permission.
8. «پیشنهاد ویژه» comes only from manual choice; referral/loyalty off shows nothing half-built.
