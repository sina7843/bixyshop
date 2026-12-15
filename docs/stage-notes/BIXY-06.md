# BIXY-06 stage notes (from the QA fix pack 2026-12-12)

Support work that the fix pack found but did not build, so BIXY-06 picks it up.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `SupportPage:send`
- `SupportPage:newTicket` (F-UI-06 form «تیکت جدید» → «فرستادن تیکت»)
- `SupportChatPage:send`
- `TicketsPage:send`
- `TicketsPage:closeTicket`
- `TicketsPage:اقدام‌های بیشتر`
- `ContactPage:send`
- `chat:open` (every live-chat entry point: footer «گفت‌وگو با پشتیبانی», contact «شروع گفت‌وگو», account support
  «شروع گفت‌وگو»; was `ContactPage:startChat`, V-05)

## Design decisions (phase E, owner-approved 2026-12-13)

- D20: a ticket references the order **and** the row (`orderRef`, `rowRef`, both Latin digits); the ticket APIs return both and the new-ticket form (C2 prefill `?order=&row=`) stores them. Lists render «سفارش 1042، ردیف 2» (Persian comma: the design copy rules forbid «·»).

## Client voice V-05: live chat is the main support channel (2026-10-17 brief)

Built in the fix pack: `apps/web/src/lib/chat.ts`, the web side of the `SupportAdapter` (`IMPLEMENTATION_DECISIONS.md`
line 21): `openChat(context?)`, `setChatProvider(provider)`. Every entry point calls `openChat()`: the footer
«گفت‌وگو با پشتیبانی» (no longer a link to `/account/support`), contact «شروع گفت‌وگو», and the account support page's
primary «شروع گفت‌وگو» (with `{ order, row }` when opened from an order, `?order=&row=`); «تیکت جدید» is secondary.
With no provider (today, and always under `?fixture=design`) it shows the S-09 toast and loads no third-party script.

This stage:
- Picks the provider behind the `SupportAdapter`: evaluate Chatwoot (self-hosted) first, then local providers such as
  Goftino and Raychat (`Requirements.md` §8.3). Pick one with a staff phone app.
- Registers it with `setChatProvider()`. The provider's key is in config, not in code. The widget loads lazily (after
  the first interaction or when the browser is idle), its launcher sits at the bottom start above the mobile tab bar and
  the BuyBar, it is RTL, its brand colour is read from the CSS token at runtime
  (`getComputedStyle(document.documentElement).getPropertyValue('--brand')`, no hex in code) and file upload is off
  (business-rules §10). Where the provider sets colour or upload only server-side (e.g. Chatwoot inbox settings),
  configure it there and document it in RUNNING.md.
- Acceptance: guests and members can chat from every store page; staff reply from the provider's phone app or from the
  web; each new chat sends a push notification; an offline message becomes a ticket; a chat started from an order
  carries the order and row; members are identified by their phone. A chat outage never blocks tickets.
- Tickets stay: requests about one order or row (D20) and messages outside working hours.

## Canned support texts (F-UI-03, UI built in the QA fix pack phase F)

`/admin/content/texts` → «متن جدید» opens «متن آماده‌ی جدید» (review: `?fixture=design&open=canned`): «عنوان», «متن»
(multiline) and the variable chips `{شماره سفارش}`, `{ردیف}`, `{بسته}`, `{مبلغ}`; save id `TextsSmsPage:ذخیره متن آماده`.

- `POST /api/admin/canned-texts` { title, body } needs `content`; a new text is «منتظر تأیید» until a second
  colleague with `content` approves it (only approved texts reach customers, as the page says); audited.
- The server validates the variables (only these four, balanced braces) and renders them per ticket from the
  ticket's order and row (`{مبلغ}` with `formatToman` rules: Persian digits, «٬», no rounding).
- Colleagues pick an approved text in the ticket reply composer (TicketsPage); the text is inserted, never sent by
  itself.

## New ticket form (F-UI-06, UI built in the QA fix pack phase F)

«تیکت جدید» on `/account/support` and the route `/account/support/new?order=&row=` (C2 links from an order) open the
form; review with `/account/support/new?fixture=design&order=1042&row=2`.

- Fields: «موضوع» (fixed list: پیگیری سفارش، برگشت وجه، احراز هویت، کیف پول، سایر), «سفارش» (optional, the customer's
  own orders), «ردیف» (optional, shown after an order is picked, rows of that order) and «پیام». **No attachments**
  (business rules §10).
- `POST /api/account/tickets` { subject, orderId?, row?, message }: the order must belong to the customer and the row
  to the order (else 422, never reveal another customer's order). Store order + row on the ticket, so TicketItem and the
  admin list show «سفارش 1042، ردیف 2» (D20). Rate-limit per customer; audited; SMS to support per the texts settings.
- `GET /api/account/orders?fields=id,date,rows` (or the orders list) feeds the «سفارش» Select; an order from the link
  that is older than the first page is still offered.
