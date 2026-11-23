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
| Images | Generated pastel 3D icons and illustrations only. No official game logos or currency icons (copyright-safe path). Currency images can be added later by management. |
| Login | OTP only; not a verification level. |
| Verification | Two levels kept. Required before payment when either the per-purchase cap or the account cap is reached; both can be active. |
| Numbers | Package amounts, order numbers and IDs in Latin digits; prices in Persian digits, never rounded. |
| Back navigation | Mobile sub-pages start with a chevron-right IconButton as the first item of the header. |
| Tickets | No attachments. |
| Admin values | Caps, level documents, SMS texts and approved texts are entered by management after launch. |
| Pricing | No price rounding anywhere (the Rates screen was corrected during handoff QA: the rounding select was removed). |
