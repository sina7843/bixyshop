# BIXY-06 contracts: support tickets, live-chat adapter, staff alerts and SLA

Mock providers only. No chat vendor (Chatwoot, Rayachat, Goftino, Raychat) is contracted or piloted; the default
`SUPPORT_PROVIDER=mock` loads no widget. Nothing here is evidence of an approved support SLA. Decisions and
client-voice conflicts: `DECISIONS.md` rows dated 2026-12-17 (BIXY-06).

## Tables (migration 0010_support)

| Table | Notes |
| --- | --- |
| `support_tickets` | `number` (identity from 5001, the tracking number), `user_id` (null for a guest), `guest_contact` (E.164 mobile or email) / `guest_name`, `channel` `web` / `contact` / `chat`, `category` (shared `TICKET_CATEGORIES`), `subject`, `status` (`OPEN`, `WAITING_FOR_CUSTOMER`, `WAITING_FOR_STAFF`, `ESCALATED`, `RESOLVED`, `CLOSED`), `priority` (`low`…`urgent`), `order_id` + `row_no` (D20), `payment_id`, `incident_event_id` (staff-only), `assignee_id`, SLA stamps (`first_response_due_at`, `resolution_due_at`, `first_responded_at`, `escalated_at`, `resolved_at`, `closed_at`), `last_customer_at`, `last_staff_at`, `customer_seen_at` |
| `support_messages` | append-only (trigger): `author` customer / staff / system, `internal` (notes, never sent to the customer), `body` (national codes and card numbers masked before storing), `attachment_id`, `source` (web / provider name), `provider_message_id` (unique per source: replay-safe) |
| `support_attachments` | images only (PNG/JPEG/WebP sniffed), ≤ 1 MB, ≤ 5 per ticket, `sha256`, `scan_status` (`pending`/`clean`/`infected`; only `clean` is served), data base64; only `scan_status` may change |
| `chat_provider_links` | provider conversation ↔ native ticket, unique `(provider, conversation_id)` |
| `support_alerts` | staff alerts, unique `dedupe_key`; `notified` (staff count), `acknowledged_by/at` |
| `canned_texts` | `pending` until a second colleague with `content` approves (`approved`) |
| `app_settings` key `support_policy` | `{ hours: { start, end }, firstResponseMinutes{priority}, resolutionHours{priority}, note }` (shared `DEFAULT_SUPPORT_POLICY`, review-required samples) |

`bixy_app` has SELECT, INSERT, UPDATE on these tables, no DELETE.

## States and clocks (shared `support.ts`)

`TICKET_TRANSITIONS` is the only map of staff moves (`moveTicket` updates conditionally on the state read). A customer
message moves `WAITING_FOR_CUSTOMER` → `WAITING_FOR_STAFF`; a staff reply moves to `WAITING_FOR_CUSTOMER` and stops the
first-response clock (and assigns an unassigned ticket to the replier). A customer message on a `RESOLVED` ticket
within `REOPEN_DAYS` (7) reopens it to `WAITING_FOR_STAFF` with fresh SLA clocks (`support.ticket.reopen` audit);
later, or on `CLOSED`, it is 409 `CONFLICT` reason `TICKET_CLOSED`. Deadlines start at the next opening when the ticket
arrives outside the support hours (Tehran, UTC+03:30, `clockStart`).

Priority: set by the server (`initialPriority`: not delivered / payment / refund / wrong player ID on a linked order =
`high`, else `normal`); staff may change it (deadlines recomputed while unanswered).

Sweeper (`sweepSupport`, every minute in `server.ts`, before the SMS outbox flush): a missed first response →
`ESCALATED`, priority one step up, one `sla.first_response` alert; a missed resolution while it is the staff's turn →
one `sla.resolution` alert; `RESOLVED` older than the reopen window → `CLOSED`.

## Alerts (PRD §8.2)

`raiseAlert(tx, { key, kind, text, ticketId, orderId, assigneeId })` inserts on the unique dedupe key; a repeat is a
no-op. A new alert writes a `support_alert` notification (in-app + SMS fallback through the BIXY-05 outbox) to the
assignee, else every active `support_agent`, else every `super_admin`; audited `support.alert`. Keys:
`ticket:<id>:priority`, `chat:<provider>:<conversation>:handoff`, `ticket:<id>:sla.first_response:<due ms>`,
`ticket:<id>:sla.resolution:<due ms>`, `ticket:<id>:escalated:<ms>`, `incident:<order_event id>`. The board acknowledges a ticket's open alerts with an explicit
`POST /api/admin/tickets/:id/ack` when it opens the ticket (`support.alert.ack`); `GET` changes nothing. No email provider exists (none
approved); SMS is the fallback channel.

Incidents: every `incident.*` order event (`orderEvent` in `orders/service.ts`: overdue, fulfilment failed, code vault
mismatch, payment mismatch) calls `supportIncident`: one alert, and the newest active ticket of that order gets an
internal system note, `urgent` priority and `incident_event_id`. Nothing customer-visible. It runs in a savepoint:
a support-side failure is audited (`support.incident.failed`) and never rolls back the order change or the incident event.

## Customer and public routes

| Route | Notes |
| --- | --- |
| `GET /api/support/info` | public: curated `SUPPORT_FAQ`, hours + note + open now, categories |
| `GET /api/support/chat` | `{ chat: WidgetConfig \| null }`; Chatwoot: base URL, website token, members' `identity { identifier (user id), identifierHash, name, phone }` |
| `POST /api/support/contact { name?, contact, subject?, message }` | public, 5 per hour per IP and 3 per hour per contact (sha-256 of the normalised value); mobile (normalised) or email; a `contact` ticket (linked to the member when signed in). 201 `{ ticket: { number, expectedReplyBy, hoursNote } }` |
| `GET /api/support/tickets?state=open\|closed` | own tickets, `unread`, counts |
| `POST /api/support/tickets { category, orderId?, row?, message }` | 10 per hour; order (id or number) must be the customer's own, the row must exist (else 422, same answer as unknown) |
| `GET /api/support/tickets/:idOrNumber` | own only (404); messages without internal notes; `canReply`, `expectedReplyBy`; order summary; marks seen |
| `POST /api/support/tickets/:id/messages { body }` | reply / reopen |
| `POST /api/support/tickets/:id/attachments` | raw `image/png\|jpeg\|webp` body, `x-file-name` (URI-encoded); 422 `VALIDATION_FAILED` reason `ATTACHMENT_TYPE` or `ATTACHMENT_INFECTED`, 413 too large, 415 other types, 409 `ATTACHMENT_LIMIT` / `TICKET_CLOSED` |
| `GET /api/support/attachments/:id` | the ticket's customer or a colleague who may see the ticket; clean only; `content-disposition: attachment` |
| `POST /api/webhooks/support-provider` | no session; `x-chatwoot-timestamp` + `x-chatwoot-signature` (see `adapter.ts`, RUNNING.md §9); 401 `CALLBACK_INVALID` otherwise |

## Staff routes (the desk: `view` + role `support_agent` or `super_admin`)

D9 keeps the §9 permissions, so the ticket desk is a role gate (shared `SUPPORT_DESK_ROLES` / `isSupportDesk` in
`rbac.ts`): other staff roles (fulfilment, catalog, pricing, risk, finance) hold `view` but get 403 on every route
below except the canned-text list and the support policy read.

| Route | Notes |
| --- | --- |
| `GET /api/admin/tickets?tab=unanswered\|mine\|waiting\|closed\|all&q=&customer=&page=` | scoped: unassigned + own, everything with `assign`; priority first, then first-response deadline; counts |
| `GET /api/admin/tickets/:idOrNumber` | 404 outside the scope; all messages incl. notes; customer = name, masked phone (`adminPhone`), KYC level, ticket count (guest: their mobile through `adminPhone` as well, an email as `s***@domain`; full only with `fullPhone`); order = rows (label, game, status, assignee) and customer-visible history only |
| `POST /api/admin/tickets/:id/messages { body, internal }` | reply or internal note; audited. `notified`: `account` (member: in-app + SMS `ticket_reply`, without the text), `sms` (guest mobile: the masked reply itself, capped at 280 characters, SMS `ticket_reply_guest` sent after commit), `none` (email guest or note: nobody told; the board warns the agent) |
| `PATCH /api/admin/tickets/:id { status?, priority? }` | transitions only; raising to high/urgent alerts once; `ESCALATED` alerts |
| `POST /api/admin/tickets/:id/assign { staffId \| null }` | claim when unassigned, release own; anything else needs `assign`; target must be a desk colleague (422 otherwise) |
| `GET /api/admin/support/staff` | colleagues for the assignee select (support agents and super admins) |
| `GET /api/admin/support/alerts`, `POST …/:id/ack`, `POST /api/admin/tickets/:id/ack` | open alerts in the queue scope (ticket-less, unassigned or own; all with `assign`); acknowledge once (409 `ALREADY_ACKNOWLEDGED`, 404 outside the scope) |
| `GET /api/admin/canned-texts`, `POST { title, body }` (`content`), `POST …/:id/approve` (`content`, never the author: `SEPARATION_OF_DUTIES`) | variables only `{شماره سفارش}`, `{ردیف}`, `{بسته}`, `{مبلغ}`, balanced braces |
| `GET /api/admin/tickets/:id/canned` | approved texts rendered for the ticket (`{مبلغ}` = whole toman, Persian digits, «٬»; never rounded) |
| `GET /api/admin/settings/support` (`view`), `PUT` (`settings`) | support policy; audited |

Support never gets player identifiers, codes, national codes or payment references from these routes, and none of
them approves KYC, refunds, prices or deliveries (those stay on their BIXY-04/05 routes and permissions).

## SupportAdapter (`modules/support/adapter.ts`)

`SupportAdapter { name, widget(user), verify(headers, raw), map(body) → ChatEvent[] }`. `ChatwootAdapter` (config
`SUPPORT_PROVIDER=chatwoot`, needs `LIVE_SUPPORT_ENABLED` and `CHATWOOT_BASE_URL`, `CHATWOOT_WEBSITE_TOKEN`,
`CHATWOOT_HMAC_TOKEN`, `CHATWOOT_WEBHOOK_SECRET`; staging refuses `LIVE_SUPPORT_ENABLED`). `MockSupportAdapter`
(default): no widget, same Chatwoot mapping, key HKDF(SESSION_SECRET, `bixyshop:support-webhook:mock:v1`), refused in
production. `applyChatEvent` mirrors each event into the conversation's native ticket under a per-conversation
advisory lock: the first event creates the ticket (member only through the signed identifier; order/row kept only
when they are that member's own), messages map to customer / staff (private = internal note), `open` alerts once,
`resolved` resolves the ticket, a reopened chat reopens it.

## Web

- `src/lib/support.ts` (API + chip mapping), `src/lib/chat.ts` (Chatwoot widget loaded on the first «شروع گفت‌وگو»,
  launcher hidden, RTL/Persian, signed `setUser`, order/row as custom attributes; no provider or a load failure →
  ticket form for members, contact form for guests; `?fixture=design` keeps the S-09 toast).
- Real loaders (fixtures off): `/account/support` (tickets, FAQ, hours, orders for the form, newest thread on
  desktop), `/account/support/new?order=&row=` (form), `/account/support/:ticketId` (thread, reply, screenshot
  upload), `/admin/tickets?ticket=` (scoped queue tabs, thread with notes, reply/note, close, assignee, approved
  canned texts, customer and order panel, mobile «اقدام‌های بیشتر» = escalate), `/contact` form submit.
- `adminAck(id)` (called when the board opens a ticket) and `adminReply` returning `notified`.
- New helper `getCsrfToken()` in `src/lib/api.ts` (raw uploads).
- Not wired: the «متن آماده‌ی جدید» dialog of `/admin/content/texts` (that page has no loader yet, BIXY-02 texts;
  the API exists), staff alert list UI (API only), the optional rule-based bot.

## Other contract changes

- `orderEvent()` now returns nothing new but calls `supportIncident` for `incident.*` kinds.
- `eventTitle` is exported from `modules/orders/index.ts`.
- New env vars: `SUPPORT_PROVIDER`, `CHATWOOT_BASE_URL`, `CHATWOOT_WEBSITE_TOKEN`, `CHATWOOT_HMAC_TOKEN`,
  `CHATWOOT_WEBHOOK_SECRET` (`.env.example`). No new error codes (reasons in `details`).

## Provider-selection notes (PRD §8.3; nothing assumed about price, availability or contract)

| Option | Fit with this code | Must be validated before choosing |
| --- | --- | --- |
| Chatwoot (self-hosted) | Implemented path: widget, HMAC identity, conversation/message webhooks mapped by `ChatwootAdapter`. Chatwoot does not sign webhooks natively in the scheme `adapter.ts` expects, so the deployment needs a signing reverse proxy (not provided) or the adapter must follow the pilot version's mechanism | Server operations, backups, push notifications to the agent app from inside Iran, webhook authenticity of the pilot version |
| Rayachat | Bot-first, human handoff, API and signed webhooks per its own material: a second `SupportAdapter` (verify + map) would be needed | SLA, local availability, data processing and retention, plan price, ticket lifecycle depth |
| Goftino | Live chat for Iranian sites; a new adapter, if its plan exposes webhooks/API | API access at the chosen plan, notification channels, export and data terms |
| Raychat | Operator chat with documented integrations; a new adapter | Current availability, developer API, bot/ticket maturity, plans, vendor support |

Whatever is chosen, tickets stay BixyShop-owned (`support_tickets`); the contact and ticket forms never depend on the
chat vendor (`SUPPORT_PROVIDER=mock` / provider down → forms).