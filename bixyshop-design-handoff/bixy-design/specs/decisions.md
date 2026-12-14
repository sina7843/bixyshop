# Design decisions (client approved)

| Decision | Detail |
|---|---|
| Design language | «پاستل بازیگوش»: light lilac background, big rounded white cards, pill buttons, soft 3D illustrations. |
| Theme | Light first, full dark theme for every screen, including both panels. |
| Font | Ravi (not the brand-book font and not Peyda). Persian digits use RaviNum2 with slightly opened spacing («فاصله کم»). |
| Orange | The logo orange is only for the single primary action of a view (and the cart badge). Text on it is near-black. Contrast on white stays as is (client decision after reviewing darker options). |
| Colleague queue | Every free row keeps its own orange «برداشتن»; this is the only exception to one-primary-per-view. |
| Header | Floating header (gap from the top) on mobile and desktop. |
| h1 scale | Store pages 28 desktop / 24 mobile; panels 24 desktop / 20 mobile. |
| Hero banners | Desktop 3:1, mobile 2:1, separate light and dark images. |
| Images | Owner decision 2026-12-13: the game image is the publisher's official store icon. Everything else is our own art: 3D icons, illustrations, game banners, article covers, and currency images in each game's style. No other official logos. Publisher icons need the owner's legal sign-off before production. |
| Login | OTP only; not a verification level. The code has 6 digits (2026-12-13). |
| Verification | Two levels kept. Required before payment when the per-purchase cap, the account cap or the «احراز برای همه‌ی خریدها» rule applies; several can be active. Automatic review through a provider (Zohal first), manual review as the other method. |
| Numbers | Package amounts, order numbers, IDs and USD prices in Latin digits; toman prices in Persian digits, never rounded. |
| Back navigation | Mobile sub-pages start with a chevron-right IconButton as the first item of the header. |
| Tickets | No attachments. Live chat is the main support channel; tickets are for order/row requests and offline hours. |
| Admin values | Caps, level documents, SMS texts and approved texts are entered by management after launch. |
| Pricing | No price rounding anywhere (the Rates screen was corrected during handoff QA: the rounding select was removed). Prices are a whole toman. |

## Client voice brief (2026-10-17), applied 2026-12-13
| Decision | Detail |
|---|---|
| Price model | USD price per package × a named dollar («دلار عمومی», «دلار پابجی» …) + profit per package (percent, fixed toman, or both). Each dollar is typed daily or comes from the rate service. Replaces per-unit rates and profit groups. |
| Package display | Compact selectable list on the game page, never cards. |
| Game page | Its own page per game, with a long SEO text behind «ادامه مطلب». |
| Order fields | Admin adds and removes fields per game or service; types «متن», «عدد», «رمز», «انتخابی». |
| Verification | The admin can require verification for every purchase, besides the two caps. |
| Support | Live chat with a phone app and notifications for staff. |
| Physical goods | Later phase, with account addresses. |

## Owner decisions on the QA round (2026-12-13)
| Decision | Detail |
|---|---|
| Manual wallet adjustment | Kept; staff with «مالی» only; ConfirmDialog; logged with staff name and reason. |
| «ثابت» price mode | Kept next to «از دلار» (manual toman price). |
| Blog editor | «تصویر» stays (article inline image block); «جدول» removed. |
| Refunded order | Listed under «انجام‌شده» with the chip «برگشت وجه شد». |
| Refund destination | The customer's wallet. |
| Mobile lists | «نمایش بیشتر» instead of page numbers. |
| Store copy | No speed claims: «شارژ سریع بازی» → «شارژ بازی با قیمت روز»; no internal notes on the store. |
| Visual QA | The one 1.02 % failure (`s3-checkout-verify-account-cap--mobile-light`) is a reference issue: the PNG is taller than the board (390×1800 instead of about 1762). No waiver and no layout change. The reference is refreshed from the approved build (`DECISIONS.md` item 14, re-export). |
