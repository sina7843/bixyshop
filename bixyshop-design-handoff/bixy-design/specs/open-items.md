# Open items

Build the structure for each of these now; do not invent final values. Sample values in the design are samples.

## Decided by management after launch (entered in the admin panel)
| Item | Where in the product | What the design shows |
|---|---|---|
| Per-purchase cap and account cap for each verification level | Admin → سقف‌ها و سطح احراز (s5-admin-limits-levels) | sample amounts |
| Documents and steps of level 1 and level 2 | same screen; customer C03 screens | sample steps |
| SMS texts per event | Admin → متن‌ها و پیامک‌ها (s5-admin-texts-sms) | sample texts with variables |
| Approved site texts (contact info, hours, FAQ, banners) | Admin content screens | samples |
| In-game currency images (optional, per package) | Admin → بازی‌ها و بسته‌ها, image slot per package | empty slot, no image (copyright-safe default) |
| Rate groups, profit groups, discount codes | Admin → نرخ و سود، تخفیف‌ها | samples |

## Waiting for technical confirmation (`requirements/technical-confirmations.fa.md`)
- Field types, validation and conditional display of each package form; sensitive data and file fields.
- Verification provider, review method per level, and the alternative method during an outage.
- Order of operations of combined profit (percent then fixed, or the reverse) and of discount vs profit. The Rates screen has a «ترتیب سود ترکیبی» select labelled «منتظر تأیید فنی».
- Rate model: the requirements say *USD price × rate group*; the Rates screen also shows per-unit rate sources (e.g. یوسی هر واحد) derived from the USD rate. Implement §6 of the requirements; the screen is the layout reference.
- Base of the cumulative verification total (after discount, before wallet), gateway currency precision, the exact amount sent per payment attempt, refund allocation per row when a code was applied.
- OTP length, expiry and resend wait (design shows a 5-digit sample).
- Providers: market rate, payment gateway, verification, SMS, chat.
- Legacy profile file structure and level mapping (A10).

## Not designed yet (build from existing patterns, then send to design review)
- Wallet top-up result: same ResultState pattern as the payment result screens.
- Empty, loading and error states that are not drawn on a board: use EmptyState (with the States images), Skeleton and Notice exactly as their READMEs describe.
- Footer legal pages («درباره ما», «قوانین», «حریم خصوصی»): not confirmed, do not add yet.
- Chat attachments: undecided, do not add.

Designed during handoff (now in `pages/`): A10 legacy import (`s5-admin-legacy-import`), A14 blog editor (`s5-admin-blog-editor`), A16 modules with referral and loyalty off by default (`s5-admin-modules`), payment result «لغو شد» (`s3-payment-result-canceled`). The admin sidebar gained «ورود پروفایل قدیمی», «بلاگ» and «ماژول‌ها».
