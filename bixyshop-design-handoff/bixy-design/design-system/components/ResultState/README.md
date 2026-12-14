# ResultState

The payment result page (P05) and the wallet top-up result.

| State | Payment | Wallet top-up |
| --- | --- | --- |
| `success` | «پرداخت تأیید شده», with the order number and amount | «کیف پول شارژ شد» |
| `failed` | «پرداخت ناموفق بود», with «تلاش دوباره» | «شارژ انجام نشد» |
| `pending` | «پرداخت در انتظار تأیید», with the text «تأیید بانک معمولاً چند دقیقه طول می‌کشد. این صفحه خودش به‌روز می‌شود.» | «شارژ در انتظار تأیید» |
| `unknown` | «نتیجه پرداخت هنوز مشخص نیست» | «نتیجه شارژ هنوز مشخص نیست» |
| `canceled` | «پرداخت لغو شد» | — |

- `pending` means the bank has answered and the confirmation is on its way. `unknown` means no answer has arrived yet. They are separate states.
- An unknown result is **never shown as a definite failure**. Tell the customer not to pay again, and give them a way to follow up.
- The top-up result page has a «بازگشت به کیف پول» button.
- **Images:** `payment-success`, `payment-failed`, `payment-pending`.
