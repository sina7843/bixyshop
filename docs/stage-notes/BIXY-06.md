# BIXY-06 stage notes (from the QA fix pack 2026-12-12)

Support work that the fix pack found but did not build, so BIXY-06 picks it up.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `SupportPage:send`
- `SupportPage:newTicket`
- `SupportChatPage:send`
- `TicketsPage:send`
- `TicketsPage:closeTicket`
- `TicketsPage:اقدام‌های بیشتر`
- `ContactPage:send`
- `ContactPage:startChat`

## Design decisions (phase E, owner-approved 2026-12-13)

- D20: a ticket references the order **and** the row (`orderRef`, `rowRef`, both Latin digits); the ticket APIs return both and the new-ticket form (C2 prefill `?order=&row=`) stores them. Lists render «سفارش 1042، ردیف 2» (Persian comma: the design copy rules forbid «·»).
