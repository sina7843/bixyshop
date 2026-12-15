# Open items

Build the structure for each of these now; do not invent final values. Sample values in the design are samples.

## Decided by management after launch (entered in the admin panel)
| Item | Where in the product | What the design shows |
|---|---|---|
| Per-purchase cap and account cap for each verification level, and the «احراز برای همه‌ی خریدها» rule | Admin → سقف‌ها و سطح احراز (s5-admin-limits-levels) | sample amounts; the rule off |
| Documents and steps of level 1 and level 2 | same screen; customer C03 screens | sample steps |
| SMS texts per event | Admin → متن‌ها و پیامک‌ها (s5-admin-texts-sms) | sample texts with variables |
| Approved site texts (contact info, hours, FAQ, banners, game SEO texts) | Admin content screens | samples |
| In-game currency images (optional, per package) | Admin → بازی‌ها و بسته‌ها, image slot per package | delivered 2026-12-13 in `Currency/` (tiers 1 to 4 per game); the PUBG Mobile sample packs use them |
| Dollars and their daily values, profit per package, discount codes | Admin → نرخ و سود، بازی‌ها و بسته‌ها، تخفیف‌ها | samples |
| Order fields per game or service | Admin → بازی‌ها و بسته‌ها → فیلدهای فرم سفارش | sample fields |

## Waiting for technical confirmation (`requirements/technical-confirmations.fa.md`)
- Validation rules and conditional display of order fields beyond the package scope; file fields. (Field types are decided: «متن», «عدد», «رمز», «انتخابی».)
- Encryption, key storage and purge job for «رمز» values (the rules are decided in `business-rules.md` §4).
- Verification provider contract (Zohal first; Finnotech or api.ir as alternatives) and the exact checks per level.
- Order of combined profit: percent then fixed is the default, as the formula reads; confirm. The order of discount vs profit is the «ترتیب سود و تخفیف» setting.
- Base of the cumulative verification total (after discount, before wallet), gateway currency precision, the exact amount sent per payment attempt, refund allocation per row when a code was applied.
- OTP expiry and resend wait (the length is decided: 6 digits).
- Providers: market rate, payment gateway, verification, SMS, chat.
- Search-engine rendering of store pages (server rendering or prerender) for game pages and articles.
- Legacy profile file structure and level mapping (A10).

## Not designed yet (build from existing patterns, then send to design review)
- Wallet top-up result: same ResultState pattern as the payment result screens.
- Empty, loading and error states that are not drawn on a board: use EmptyState (with the States images), Skeleton and Notice exactly as their READMEs describe.
- Footer legal pages («درباره ما», «قوانین», «حریم خصوصی»): not confirmed, do not add yet.
- Chat attachments: off.
- Live chat widget: its look is the provider's; only the launcher position (bottom start, above the mobile bars) and the brand colour are ours.
- Physical goods and account addresses: later phase.

## Resolved on 2026-12-13
- Rate model: USD price × a named dollar + profit per package (client voice). The per-unit rate rows and profit groups on the Rates screen are replaced (fix pack V-01).
- Review method per level: «سرویس خودکار» or «بررسی دستی همکار»; outage behaviour: «رفتن به صف بررسی دستی» (default) or «منتظر ماندن تا برگشت سرویس».
- Sensitive data in order forms: «رمز» fields are allowed under the rules in `business-rules.md` §4.
- OTP length: 6 digits.

Designed during handoff (now in `pages/`): A10 legacy import (`s5-admin-legacy-import`), A14 blog editor (`s5-admin-blog-editor`), A16 modules with referral and loyalty off by default (`s5-admin-modules`), payment result «لغو شد» (`s3-payment-result-canceled`). The admin sidebar gained «ورود پروفایل قدیمی», «بلاگ» and «ماژول‌ها».
