# ConfirmDialog

Confirmation dialog for irreversible or money actions. `Modal` on desktop, `BottomSheet` below 768 px.

- The title is a short question, and the confirm button repeats its verb. Example: title «برگشت وجه این ردیف؟», button «برگشت وجه».
- The second button is always «انصراف». First focus goes to «انصراف», and Esc cancels.
- `danger` makes the confirm button red: use it for delete, block and refund.
- `requireReason` shows a reason field. Until a reason is written or chosen, the confirm button is disabled, with «علت را بنویسید.» under it.
- Amounts use `formatToman`. Order numbers use Latin digits inside `bdi`.

UI copy. Use it exactly; `{…}` are variables.

| Action | Title | Body | Button |
|---|---|---|---|
| Refund a row | برگشت وجه این ردیف؟ | مبلغ {مبلغ} به کیف پول مشتری برمی‌گردد. این کار برگشت‌پذیر نیست. | برگشت وجه |
| Approve a refund | تأیید برگشت وجه؟ | {مبلغ} برای سفارش {شماره سفارش} برگشت داده می‌شود. | تأیید |
| Reject a refund | رد برگشت وجه؟ | علت رد را بنویسید. (`requireReason`) | رد درخواست |
| Change assignee | تغییر مسئول؟ | این ردیف به {نام همکار} سپرده می‌شود. | تغییر مسئول |
| Return to queue | برگشت به صف؟ | علت را بنویسید. ردیف دوباره بدون مسئول می‌شود. (`requireReason`) | برگشت به صف |
| Delete | حذف شود؟ | «{نام}» حذف می‌شود و برنمی‌گردد. | حذف |
| Block account | حساب مسدود شود؟ | مشتری تا رفع مسدودی نمی‌تواند وارد شود. | مسدود کردن |
| Confirm legacy level | سطح ثبت شود؟ | سطح {سطح} با نام شما در تاریخچه ثبت می‌شود. | ثبت سطح |
| Manual wallet adjustment | اصلاح کیف پول؟ | Increase: {مبلغ} به کیف پول {شماره موبایل} اضافه می‌شود. Decrease: {مبلغ} از کیف پول {شماره موبایل} کم می‌شود. Both end with: علت و نام شما در تاریخچه ثبت می‌شود. | ثبت اصلاح |
