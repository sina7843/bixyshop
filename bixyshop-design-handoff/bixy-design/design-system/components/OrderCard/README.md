# OrderCard

One order in the customer's order list (C01): number, date, item summary, payment status, fulfilment progress («۱ از ۲ ردیف انجام شده») and amount.

- **Overall status:** «در صف», «بخشی انجام شده» or «واریز شد», derived from the number of fulfilled rows.
- **Explicit status (`status`):** when given, it wins over the row count.
  - `unpaid`: «در انتظار پرداخت», with no fulfilment chip.
  - `failed`: «پرداخت ناموفق».
  - `refunded`: «برگشت وجه شد».
  - `canceled`: «لغو شد».
- **Order filter:** a fully refunded order goes under «انجام‌شده» with the chip «برگشت وجه شد», not under «در حال انجام».
- **No customer actions:** the customer gets no «ویرایش», «لغو» or «خرید مجدد». The card only leads to the order details and to support.
