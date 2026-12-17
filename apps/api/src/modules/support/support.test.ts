// BIXY-06 integration tests (real PostgreSQL, mock SMS, mock payment, Chatwoot-shaped webhooks signed with a test
// secret; no network): order-linked tickets with later replies after a new login, reopen rules, live-chat handoff
// mirrored into a durable ticket, offline tickets, one alert per priority event, SLA escalation, attachments,
// scoped queues and what support may (not) see or do.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { and, eq } from 'drizzle-orm'
import { buildApp } from '../../app'
import { auditEvents, notifications, smsOutbox, supportAlerts, supportMessages, supportTickets } from '../../db/schema'
import { loginAs, testConfig, testDb } from '../../../test/helpers'
import { MockPaymentProvider } from '../payments/provider'
import { seedMockSale } from '../../cli/seed-mock-sale'
import { MockSupportAdapter, supportWebhookSignature } from './adapter'
import { maskSensitive, sweepSupport } from './service'

const CW = {
  SUPPORT_PROVIDER: 'chatwoot',
  CHATWOOT_BASE_URL: 'https://chat.bixy.test',
  CHATWOOT_WEBSITE_TOKEN: 'test-website-token',
  CHATWOOT_HMAC_TOKEN: 'test-identity-hmac-token-0123',
  CHATWOOT_WEBHOOK_SECRET: 'test-webhook-signing-0123456789',
}

let app: FastifyInstance
let cw: FastifyInstance
beforeAll(async () => {
  app = await buildApp(testConfig(), { db: testDb, payments: new MockPaymentProvider() })
  cw = await buildApp(testConfig(CW), { db: testDb, payments: new MockPaymentProvider() })
})
afterAll(async () => {
  await app.close()
  await cw.close()
})
beforeEach(async () => {
  await seedMockSale(testDb, app.config)
})

type H = Record<string, string>
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, headers: H = {}, payload?: unknown, a = app) =>
  a.inject({ method, url, headers, ...(payload !== undefined ? { payload: payload as object } : {}) })
const ok = async (p: ReturnType<typeof call>, status = 200) => {
  const r = await p
  expect(r.statusCode, r.body).toBe(status)
  return r.json()
}
const PLAYER = { player_id: '51234567' }

/** A paid top-up order of the fictional mock game (row 1 waits in the fulfilment queue). */
async function paidOrder(h: H) {
  const pkgs = (await ok(call('GET', '/api/games/mock-arcade-test', h))).game.packages as { id: string; fulfillmentType: string }[]
  const pkg = pkgs.find((p) => p.fulfillmentType === 'player_topup')!
  await ok(call('POST', '/api/cart/lines', h, { packageId: pkg.id, quantity: 1, fields: PLAYER }), 201)
  const quote = (await ok(call('POST', '/api/cart/quote', h), 201)).quote
  const order = (await ok(call('POST', '/api/orders', h, { quoteId: quote.id }), 201)).order
  const pay = (await ok(call('POST', '/api/payments/start', h, { orderId: order.id }), 201)) as { redirectUrl: string }
  const authority = new URL(pay.redirectUrl, 'http://x').searchParams.get('authority')!
  await ok(call('POST', `/api/payments/mock/${authority}/complete`, h, { outcome: 'success' }))
  return order as { id: string; number: number }
}

const alerts = () => testDb.select().from(supportAlerts)
const ticketRow = async (id: string) => (await testDb.select().from(supportTickets).where(eq(supportTickets.id, id)))[0]!

describe('order-linked ticket, reply after a new login, reopen', () => {
  it('customer opens a ticket on their own order and row; staff are alerted once; the reply is there after signing in again', async () => {
    const agent = await loginAs(['support_agent'])
    const c = await loginAs(['customer'])
    const o = await paidOrder(c.headers)

    // Another customer's order or a missing row is refused without revealing anything.
    const other = await loginAs(['customer'])
    expect((await call('POST', '/api/support/tickets', other.headers, { category: 'not_delivered', orderId: String(o.number), message: 'x' })).statusCode).toBe(422)
    expect((await call('POST', '/api/support/tickets', c.headers, { category: 'not_delivered', orderId: o.id, row: 9, message: 'x' })).statusCode).toBe(422)
    // Anonymous users get no ticket API.
    expect((await call('GET', '/api/support/tickets')).statusCode).toBe(401)

    const t = (await ok(call('POST', '/api/support/tickets', c.headers, { category: 'not_delivered', orderId: String(o.number), row: 1, message: 'شارژ نرسیده است.\nلطفاً بررسی کنید.' }), 201)).ticket
    expect(t).toMatchObject({ status: 'OPEN', orderRef: String(o.number), rowRef: '1', category: 'not_delivered', channel: 'web' })
    expect(t.number).toBeGreaterThanOrEqual(5001)
    expect(t.expectedReplyBy).toBeTruthy()
    const row = await ticketRow(t.id)
    expect(row.priority).toBe('high') // a missing delivery on a linked order
    // One alert, delivered to the support agent in-app and by SMS (outbox flushed after the response).
    const a = await alerts()
    expect(a.map((x) => x.kind)).toEqual(['ticket.priority'])
    expect(a[0]!.notified).toBe(1)
    expect((await testDb.select().from(notifications).where(and(eq(notifications.userId, agent.user.id), eq(notifications.kind, 'support_alert')))).length).toBe(1)
    expect((await testDb.select().from(smsOutbox).where(eq(smsOutbox.phoneE164, agent.user.phoneE164))).map((s) => s.template)).toEqual(['support_alert'])

    // The agent sees it, adds an internal note and replies.
    const list = await ok(call('GET', '/api/admin/tickets?tab=unanswered', agent.headers))
    expect(list.tickets.map((x: { id: string }) => x.id)).toContain(t.id)
    await ok(call('POST', `/api/admin/tickets/${t.id}/messages`, agent.headers, { body: 'یادداشت داخلی: ردیف را بررسی کردم.', internal: true }), 201)
    const r = await ok(call('POST', `/api/admin/tickets/${t.id}/messages`, agent.headers, { body: 'سلام، ردیف شما در صف انجام است.' }), 201)
    expect(r.ticket.status).toBe('WAITING_FOR_CUSTOMER')
    expect((await ticketRow(t.id))).toMatchObject({ assigneeId: agent.user.id })
    expect((await ticketRow(t.id)).firstRespondedAt).not.toBeNull()
    // The SMS goes out in an onResponse hook, after inject resolves: wait for it instead of racing it.
    await vi.waitFor(async () => expect((await testDb.select().from(smsOutbox).where(eq(smsOutbox.phoneE164, c.user.phoneE164))).map((s) => s.template)).toContain('ticket_reply'))

    // A new login (new session) of the same customer sees the reply, never the internal note.
    const { createSession } = await import('../../core/sessions')
    const { csrfTokenFor } = await import('../../core/csrf')
    const s2 = await createSession(testDb, { userId: c.user.id, kind: 'customer', mfaVerifiedAt: null })
    const csrf = csrfTokenFor(process.env.SESSION_SECRET!, s2.id)
    const h2 = { cookie: `bx_sid=${s2.token}; bx_csrf=${csrf}`, 'x-csrf-token': csrf, origin: process.env.PUBLIC_ORIGIN! }
    const mine = await ok(call('GET', '/api/support/tickets', h2))
    expect(mine.tickets[0]).toMatchObject({ id: t.id, status: 'WAITING_FOR_CUSTOMER', unread: true })
    const detail = await ok(call('GET', `/api/support/tickets/${t.number}`, h2))
    expect(detail.ticket.messages.map((m: { author: string }) => m.author)).toEqual(['customer', 'staff'])
    expect(detail.ticket.messages[1].body).toBe('سلام، ردیف شما در صف انجام است.')
    expect(JSON.stringify(detail)).not.toContain('یادداشت داخلی')
    expect(detail.order.lines[0]).toMatchObject({ lineNo: 1, status: 'queued' })
    expect((await ok(call('GET', '/api/support/tickets', h2))).tickets[0].unread).toBe(false)
    // Someone else cannot read it.
    expect((await call('GET', `/api/support/tickets/${t.id}`, other.headers)).statusCode).toBe(404)

    // Customer answers → staff turn again.
    expect((await ok(call('POST', `/api/support/tickets/${t.id}/messages`, h2, { body: 'ممنون' }), 201)).ticket.status).toBe('WAITING_FOR_STAFF')
  })

  it('a resolved ticket reopens on a new message within the window; afterwards it closes and refuses messages', async () => {
    const agent = await loginAs(['support_agent'])
    const c = await loginAs(['customer'])
    const t = (await ok(call('POST', '/api/support/tickets', c.headers, { category: 'other', message: 'سؤال درباره سقف خرید' }), 201)).ticket
    expect((await ticketRow(t.id)).priority).toBe('normal')
    expect(await alerts()).toHaveLength(0) // not a priority ticket
    await ok(call('POST', `/api/admin/tickets/${t.id}/messages`, agent.headers, { body: 'پاسخ' }), 201)
    await ok(call('PATCH', `/api/admin/tickets/${t.id}`, agent.headers, { status: 'RESOLVED' }))
    // Staff cannot reply to a resolved ticket; a forbidden move is refused.
    expect((await call('POST', `/api/admin/tickets/${t.id}/messages`, agent.headers, { body: 'x' })).statusCode).toBe(409)

    const re = await ok(call('POST', `/api/support/tickets/${t.id}/messages`, c.headers, { body: 'هنوز مشکل دارم' }), 201)
    expect(re.ticket.status).toBe('WAITING_FOR_STAFF')
    const after = await ticketRow(t.id)
    expect(after.resolvedAt).toBeNull()
    expect(after.firstRespondedAt).toBeNull() // fresh SLA clock
    expect(JSON.stringify(await testDb.select().from(auditEvents))).toContain('support.ticket.reopen')

    // Resolved again, then 8 days pass: the sweeper closes it and the customer must open a new ticket.
    await ok(call('PATCH', `/api/admin/tickets/${t.id}`, agent.headers, { status: 'RESOLVED' }))
    await testDb.update(supportTickets).set({ resolvedAt: new Date(Date.now() - 8 * 86_400_000) }).where(eq(supportTickets.id, t.id))
    const late = await call('POST', `/api/support/tickets/${t.id}/messages`, c.headers, { body: 'باز هم' })
    expect(late.statusCode).toBe(409)
    expect(late.json().details.reason).toBe('TICKET_CLOSED')
    expect((await sweepSupport(testDb)).closed).toBe(1)
    expect((await ticketRow(t.id)).status).toBe('CLOSED')
    expect((await ok(call('GET', `/api/support/tickets/${t.id}`, c.headers))).ticket.canReply).toBe(false)
  })
})

describe('live chat handoff (Chatwoot adapter, signed test webhooks)', () => {
  const hook = (body: object, o: { secret?: string | Buffer; ts?: number; a?: FastifyInstance } = {}) => {
    const raw = JSON.stringify(body)
    const ts = String(o.ts ?? Math.floor(Date.now() / 1000))
    return (o.a ?? cw).inject({ method: 'POST', url: '/api/webhooks/support-provider', headers: { 'content-type': 'application/json', 'x-chatwoot-timestamp': ts, 'x-chatwoot-signature': supportWebhookSignature(o.secret ?? CW.CHATWOOT_WEBHOOK_SECRET, ts, raw) }, payload: raw })
  }

  it('signed identity for members; handoff becomes a durable order-linked ticket; replays are inert', async () => {
    const agent = await loginAs(['support_agent'])
    const c = await loginAs(['customer'])
    const o = await paidOrder(c.headers)

    const w = (await ok(call('GET', '/api/support/chat', c.headers, undefined, cw))).chat
    expect(w).toMatchObject({ provider: 'chatwoot', baseUrl: CW.CHATWOOT_BASE_URL, websiteToken: CW.CHATWOOT_WEBSITE_TOKEN, identity: { identifier: c.user.id, phone: c.user.phoneE164 } })
    expect(w.identity.identifierHash).toBe(createHmac('sha256', CW.CHATWOOT_HMAC_TOKEN).update(c.user.id).digest('hex'))
    expect(JSON.stringify(w)).not.toContain(CW.CHATWOOT_HMAC_TOKEN)
    expect((await ok(call('GET', '/api/support/chat', {}, undefined, cw))).chat.identity).toBeNull() // guests: no identity

    // Forged, stale and unsigned webhooks are refused before anything happens.
    const conv = { event: 'conversation_created', id: 77, status: 'open', meta: { sender: { identifier: c.user.id, name: 'سارا', type: 'contact' } }, custom_attributes: { order: String(o.number), row: '1' } }
    expect((await hook(conv, { secret: 'wrong-secret-0123456789abc' })).statusCode).toBe(401)
    expect((await hook(conv, { ts: Math.floor(Date.now() / 1000) - 3600 })).statusCode).toBe(401)
    expect((await cw.inject({ method: 'POST', url: '/api/webhooks/support-provider', headers: { 'content-type': 'application/json' }, payload: JSON.stringify(conv) })).statusCode).toBe(401)

    const r1 = await ok(hook(conv))
    const t = await ticketRow(r1.ticketId)
    expect(t).toMatchObject({ channel: 'chat', userId: c.user.id, orderId: o.id, rowNo: 1, status: 'OPEN' })
    expect((await alerts()).map((x) => x.kind)).toEqual(['chat.handoff'])
    // Replay of the same event: same ticket, no second alert.
    expect((await ok(hook(conv))).ticketId).toBe(t.id)
    expect(await alerts()).toHaveLength(1)
    expect((await testDb.select().from(notifications).where(and(eq(notifications.userId, agent.user.id), eq(notifications.kind, 'support_alert')))).length).toBe(1)

    // Messages: customer, agent reply (stops the first-response clock), private agent note; each replayed once.
    const msg = (id: number, type: 'incoming' | 'outgoing', content: string, priv = false) => ({ event: 'message_created', id, content, message_type: type, private: priv, conversation: { id: 77, meta: { sender: { identifier: c.user.id } } }, sender: type === 'incoming' ? { type: 'contact', identifier: c.user.id } : { type: 'user', name: 'نیلوفر' } })
    for (const m of [msg(1001, 'incoming', 'شارژ نرسید'), msg(1002, 'outgoing', 'بررسی می‌کنم'), msg(1003, 'outgoing', 'یادداشت', true)]) {
      expect((await ok(hook(m))).applied).toBe(1)
      expect((await ok(hook(m))).applied).toBe(0)
    }
    const msgs = await testDb.select().from(supportMessages).where(eq(supportMessages.ticketId, t.id))
    expect(msgs).toHaveLength(4) // system + 3
    const after = await ticketRow(t.id)
    expect(after.status).toBe('WAITING_FOR_CUSTOMER')
    expect(after.firstRespondedAt).not.toBeNull()

    // The customer sees the chat transcript in their account (not the private note) and can continue as a ticket.
    const d = await ok(call('GET', `/api/support/tickets/${t.id}`, c.headers))
    expect(d.ticket.messages.map((m: { body: string }) => m.body)).toEqual(['گفت‌وگوی آنلاین شروع شد (chatwoot).', 'شارژ نرسید', 'بررسی می‌کنم'])
    expect(d.ticket.messages[2].name).toBe('نیلوفر، پشتیبانی')
    await ok(call('POST', `/api/support/tickets/${t.id}/messages`, c.headers, { body: 'ادامه در تیکت' }), 201)

    // Chat resolved in the provider → ticket resolved; reopened chat → staff turn again.
    await ok(hook({ event: 'conversation_status_changed', id: 77, status: 'resolved' }))
    expect((await ticketRow(t.id)).status).toBe('RESOLVED')
    await ok(hook({ event: 'conversation_status_changed', id: 77, status: 'open' }))
    expect((await ticketRow(t.id)).status).toBe('WAITING_FOR_STAFF')
    expect(await alerts()).toHaveLength(1)
  })

  it('a guest cannot attach someone else\'s order to a chat; the mock adapter refuses Chatwoot-signed events', async () => {
    const c = await loginAs(['customer'])
    const o = await paidOrder(c.headers)
    const guest = await ok(hook({ event: 'conversation_created', id: 'g-9', status: 'pending', meta: { sender: { name: 'مهمان', phone_number: '+989351112233', type: 'contact' } }, custom_attributes: { order: String(o.number), row: '1' } }))
    expect(await ticketRow(guest.ticketId)).toMatchObject({ userId: null, orderId: null, rowNo: null, guestContact: '+989351112233' })
    expect(await alerts()).toHaveLength(0) // pending = the bot/queue still has it; no human handoff yet
    // A forged identifier (not a user) stays a guest.
    const forged = await ok(hook({ event: 'conversation_created', id: 'g-10', status: 'open', meta: { sender: { identifier: '00000000-0000-4000-8000-000000000000', type: 'contact' } } }))
    expect((await ticketRow(forged.ticketId)).userId).toBeNull()

    // Default (mock) provider: no widget, so the web falls back to the ticket form; only its own key is accepted.
    expect((await ok(call('GET', '/api/support/chat', c.headers))).chat).toBeNull()
    expect((await hook({ event: 'conversation_created', id: 5, status: 'open' }, { a: app })).statusCode).toBe(401)
    const mockKey = new MockSupportAdapter(app.config).key()
    expect((await ok(hook({ event: 'conversation_created', id: 5, status: 'open' }, { a: app, secret: mockKey }))).applied).toBe(1)
  })
})

describe('offline ticket (no chat provider)', () => {
  it('the contact form is limited per contact too, so rotating addresses cannot flood one number', async () => {
    const send = (contact: string) => call('POST', '/api/support/contact', { origin: process.env.PUBLIC_ORIGIN! }, { contact, message: 'سلام' })
    for (let i = 0; i < 3; i++) expect((await send('09121112233')).statusCode).toBe(201)
    expect((await send('09121112233')).statusCode).toBe(429)
    expect((await send('09124445566')).statusCode).toBe(201) // same IP, 5th request: the IP bucket still has room
  })
  it('a guest message from the contact page becomes a ticket with a tracking number and expected reply time', async () => {
    const r = await ok(call('POST', '/api/support/contact', { origin: process.env.PUBLIC_ORIGIN! }, { name: 'مهمان', contact: '۰۹۳۵ ۱۲۰ ۴۴۱۰', subject: 'احراز هویت', message: 'سؤال درباره احراز' }), 201)
    expect(r.ticket.number).toBeGreaterThanOrEqual(5001)
    expect(r.ticket.expectedReplyBy).toBeTruthy()
    const [t] = await testDb.select().from(supportTickets)
    expect(t).toMatchObject({ channel: 'contact', userId: null, guestContact: '+989351204410', category: 'kyc' })
    expect((await call('POST', '/api/support/contact', {}, { contact: 'not-a-contact', message: 'x' })).statusCode).toBe(422)
    // Support sees the guest's mobile masked like a member's; only fullPhone roles (here the super admin) see it all.
    const agent = await loginAs(['support_agent'])
    const boss = await loginAs(['super_admin'])
    expect((await ok(call('GET', `/api/admin/tickets/${t!.id}`, agent.headers))).customer).toMatchObject({ id: null, phone: '0935***4410' })
    expect((await ok(call('GET', `/api/admin/tickets/${t!.id}`, boss.headers))).customer.phone).toBe('09351204410')
    expect((await ok(call('GET', '/api/admin/tickets?tab=all', agent.headers))).tickets[0].phone).toBe('0935***4410')
    // The reply reaches the guest by SMS (the guest has no account to read the thread), masked like any reply.
    const rep = await ok(call('POST', `/api/admin/tickets/${t!.id}/messages`, agent.headers, { body: 'سلام، کد ملی 0499370899 را نفرستید؛ سطح ۲ با شاهکار است.' }), 201)
    expect(rep.notified).toBe('sms')
    const [sms] = await testDb.select().from(smsOutbox).where(and(eq(smsOutbox.phoneE164, '+989351204410'), eq(smsOutbox.template, 'ticket_reply_guest')))
    expect(sms!.body).toContain(`پاسخ پیام ${t!.number}`)
    expect(sms!.body).toContain('سطح ۲ با شاهکار')
    expect(sms!.body).not.toContain('0499370899')
    // A guest who left an email: masked for support, and the reply says nobody was notified (no email provider).
    const e = await ok(call('POST', '/api/support/contact', { origin: process.env.PUBLIC_ORIGIN! }, { contact: 'Sara.K@example.com', message: 'سلام' }), 201)
    const [et] = await testDb.select().from(supportTickets).where(eq(supportTickets.number, e.ticket.number))
    expect((await ok(call('GET', `/api/admin/tickets/${et!.id}`, agent.headers))).customer.phone).toBe('s***@example.com')
    expect((await ok(call('POST', `/api/admin/tickets/${et!.id}/messages`, agent.headers, { body: 'پاسخ' }), 201)).notified).toBe('none')
    // The public FAQ and hours need no login.
    const info = await ok(call('GET', '/api/support/info'))
    expect(info.faq.length).toBeGreaterThan(0)
    expect(info.hours).toMatchObject({ start: 9, end: 24 })
  })
})

describe('SLA escalation and alerts', () => {
  it('a missed first response escalates once and alerts once; a reply in time stops the clock', async () => {
    await loginAs(['support_agent'])
    const agent2 = await loginAs(['support_agent'])
    const c = await loginAs(['customer'])
    const t1 = (await ok(call('POST', '/api/support/tickets', c.headers, { category: 'other', message: 'یک' }), 201)).ticket
    const t2 = (await ok(call('POST', '/api/support/tickets', c.headers, { category: 'other', message: 'دو' }), 201)).ticket
    await ok(call('POST', `/api/admin/tickets/${t2.id}/messages`, agent2.headers, { body: 'پاسخ' }), 201)
    const due = (await ticketRow(t1.id)).firstResponseDueAt!
    const later = new Date(due.getTime() + 60_000)
    expect((await sweepSupport(testDb, later)).escalated).toBe(1)
    expect(await ticketRow(t1.id)).toMatchObject({ status: 'ESCALATED', priority: 'high' })
    expect((await ticketRow(t2.id)).status).toBe('WAITING_FOR_CUSTOMER')
    expect((await sweepSupport(testDb, new Date(later.getTime() + 60_000))).escalated).toBe(0)
    const a = (await alerts()).filter((x) => x.kind === 'sla.first_response')
    expect(a).toHaveLength(1)
    expect(a[0]!.notified).toBe(2) // both support agents (nobody assigned)
    // Viewing changes nothing; the explicit POST (sent by the board when it opens the ticket) acknowledges.
    await ok(call('GET', `/api/admin/tickets/${t1.id}`, agent2.headers))
    expect((await alerts()).some((x) => x.acknowledgedAt === null)).toBe(true)
    const opened = await ok(call('POST', `/api/admin/tickets/${t1.id}/ack`, agent2.headers))
    expect(opened.acknowledged).toBeGreaterThan(0)
    expect((await alerts()).every((x) => x.acknowledgedBy === agent2.user.id)).toBe(true)
    expect((await call('POST', `/api/admin/support/alerts/${a[0]!.id}/ack`, agent2.headers)).statusCode).toBe(409)
    // Resolution deadline missed while it is still the staff's turn: one alert, however often the sweeper runs.
    const resDue = (await ticketRow(t1.id)).resolutionDueAt!
    for (const m of [1, 2, 3]) await sweepSupport(testDb, new Date(resDue.getTime() + m * 60_000))
    expect((await alerts()).filter((x) => x.kind === 'sla.resolution' && x.ticketId === t1.id)).toHaveLength(1)

    // Raising priority alerts once even if repeated.
    await ok(call('PATCH', `/api/admin/tickets/${t2.id}`, agent2.headers, { priority: 'urgent' }))
    await ok(call('PATCH', `/api/admin/tickets/${t2.id}`, agent2.headers, { priority: 'normal' }))
    await ok(call('PATCH', `/api/admin/tickets/${t2.id}`, agent2.headers, { priority: 'urgent' }))
    expect((await alerts()).filter((x) => x.kind === 'ticket.priority')).toHaveLength(1)
  })

  it('an order incident reaches support once and marks the open ticket of that order urgent (staff-only)', async () => {
    await loginAs(['support_agent'])
    const op = await loginAs(['fulfillment_operator'])
    const c = await loginAs(['customer'])
    const o = await paidOrder(c.headers)
    const t = (await ok(call('POST', '/api/support/tickets', c.headers, { category: 'other', orderId: o.id, message: 'کی انجام می‌شود؟' }), 201)).ticket
    await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, op.headers))
    await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/followup`, op.headers, { reason: 'آی‌دی پیدا نشد' }))
    const inc = (await alerts()).filter((x) => x.kind === 'incident.fulfillment_failed')
    expect(inc).toHaveLength(1)
    expect(inc[0]!.ticketId).toBe(t.id)
    expect(await ticketRow(t.id)).toMatchObject({ priority: 'urgent' })
    const d = await ok(call('GET', `/api/support/tickets/${t.id}`, c.headers))
    expect(JSON.stringify(d)).not.toContain('incident')
  })
})

describe('what support sees and may do', () => {
  it('masked phone, no identifiers, codes, payment refs or national code; no refund/KYC/fulfil actions; scoped queues', async () => {
    const a1 = await loginAs(['support_agent'])
    const a2 = await loginAs(['support_agent'])
    const boss = await loginAs(['super_admin'])
    const c = await loginAs(['customer'])
    const o = await paidOrder(c.headers)
    const t = (await ok(call('POST', '/api/support/tickets', c.headers, { category: 'wrong_player_id', orderId: o.id, row: 1, message: 'کد ملی من 0499370899 و کارت 6037-9911-2233-4455' }), 201)).ticket

    const d = await ok(call('GET', `/api/admin/tickets/${t.id}`, a1.headers))
    const json = JSON.stringify(d)
    expect(d.customer.phone).toMatch(/^\d{4}\*\*\*\d{4}$/)
    expect(json).not.toContain(PLAYER.player_id)
    expect(json).not.toContain('0499370899')
    expect(json).not.toContain('2233-4455')
    expect(json).toContain('•••• 4455')
    expect(json).not.toMatch(/refId|merchantRef|authority|fields/)
    expect(d.order.lines[0]).toEqual(expect.objectContaining({ lineNo: 1, status: 'queued' }))
    // Forbidden actions stay forbidden for support.
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, a1.headers)).statusCode).toBe(403)
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/refund`, a1.headers, { reason: 'x' })).statusCode).toBe(403)
    expect((await call('GET', `/api/admin/customers/${c.user.id}/kyc`, a1.headers)).statusCode).toBe(403)
    expect((await call('PUT', '/api/admin/settings/support', a1.headers, { hours: { start: 0, end: 24 }, firstResponseMinutes: { low: 1, normal: 1, high: 1, urgent: 1 }, resolutionHours: { low: 1, normal: 1, high: 1, urgent: 1 }, note: 'x' })).statusCode).toBe(403)
    expect((await call('POST', '/api/admin/canned-texts', a1.headers, { title: 'x', body: 'y' })).statusCode).toBe(403)

    // Assignment: a1 claims; a2 no longer sees it and cannot take it; the boss (assign) reassigns.
    await ok(call('POST', `/api/admin/tickets/${t.id}/assign`, a1.headers, { staffId: a1.user.id }))
    expect((await call('GET', `/api/admin/tickets/${t.id}`, a2.headers)).statusCode).toBe(404)
    expect((await call('POST', `/api/admin/tickets/${t.id}/messages`, a2.headers, { body: 'x' })).statusCode).toBe(404)
    expect((await ok(call('GET', '/api/admin/tickets?tab=all', a2.headers))).tickets).toHaveLength(0)
    expect((await call('POST', `/api/admin/tickets/${t.id}/assign`, a1.headers, { staffId: a2.user.id })).statusCode).toBe(403)
    await ok(call('POST', `/api/admin/tickets/${t.id}/assign`, boss.headers, { staffId: a2.user.id }))
    expect((await call('GET', `/api/admin/tickets/${t.id}`, a2.headers)).statusCode).toBe(200)
    expect((await call('POST', `/api/admin/tickets/${t.id}/assign`, boss.headers, { staffId: c.user.id })).statusCode).toBe(422)
    // Customers and MFA-less staff get nothing from the staff API.
    expect((await call('GET', '/api/admin/tickets', c.headers)).statusCode).toBe(403)
    expect((await call('GET', '/api/admin/tickets', (await loginAs(['support_agent'], { mfa: false })).headers)).statusCode).toBe(403)
    expect(maskSensitive('شماره سفارش 1042')).toBe('شماره سفارش 1042')
    expect(maskSensitive('موبایلم 9121234567 است')).toBe('موبایلم 9121234567 است') // a mobile without its 0 is not a national code
  })

  it('only the support desk (support agent, super admin) reads, answers or is assigned tickets; alerts follow the queue scope', async () => {
    const a1 = await loginAs(['support_agent'])
    const a2 = await loginAs(['support_agent'])
    const boss = await loginAs(['super_admin'])
    const c = await loginAs(['customer'])
    const t = (await ok(call('POST', '/api/support/tickets', c.headers, { category: 'payment', message: 'پول کم شد' }), 201)).ticket
    for (const role of ['pricing_manager', 'finance_admin', 'fulfillment_operator', 'catalog_manager', 'risk_reviewer'] as const) {
      const h = (await loginAs([role])).headers
      for (const [m, u, body] of [
        ['GET', '/api/admin/tickets'],
        ['GET', `/api/admin/tickets/${t.id}`],
        ['POST', `/api/admin/tickets/${t.id}/messages`, { body: 'x' }],
        ['PATCH', `/api/admin/tickets/${t.id}`, { status: 'RESOLVED' }],
        ['POST', `/api/admin/tickets/${t.id}/assign`, { staffId: null }],
        ['GET', '/api/admin/support/alerts'],
        ['GET', `/api/admin/tickets/${t.id}/canned`],
      ] as const)
        expect((await call(m, u, h, body)).statusCode, `${role} ${m} ${u}`).toBe(403)
    }
    const op = await loginAs(['fulfillment_operator'])
    expect((await call('POST', `/api/admin/tickets/${t.id}/assign`, boss.headers, { staffId: op.user.id })).statusCode).toBe(422)

    // An alert of a ticket assigned to a1 is neither listed for nor acknowledgeable by a2; a1 and the boss see it.
    await ok(call('POST', `/api/admin/tickets/${t.id}/assign`, a1.headers, { staffId: a1.user.id }))
    await ok(call('PATCH', `/api/admin/tickets/${t.id}`, a1.headers, { priority: 'urgent' }))
    const [al] = (await alerts()).filter((x) => x.ticketId === t.id)
    expect(al).toBeTruthy()
    expect((await ok(call('GET', '/api/admin/support/alerts', a2.headers))).alerts.map((x: { id: string }) => x.id)).not.toContain(al!.id)
    expect((await call('POST', `/api/admin/support/alerts/${al!.id}/ack`, a2.headers)).statusCode).toBe(404)
    expect((await call('POST', `/api/admin/tickets/${t.id}/ack`, a2.headers)).statusCode).toBe(404)
    expect((await ok(call('GET', '/api/admin/support/alerts', boss.headers))).alerts.map((x: { id: string }) => x.id)).toContain(al!.id)
    await ok(call('POST', `/api/admin/support/alerts/${al!.id}/ack`, a1.headers))
  })

  it('canned texts need a second colleague, render the ticket\'s order and amount in toman, and only approved ones are offered', async () => {
    const cm1 = await loginAs(['catalog_manager'])
    const cm2 = await loginAs(['catalog_manager'])
    const agent = await loginAs(['support_agent'])
    const c = await loginAs(['customer'])
    const o = await paidOrder(c.headers)
    expect((await call('POST', '/api/admin/canned-texts', cm1.headers, { title: 'بد', body: 'سلام {نام}' })).statusCode).toBe(422)
    const x = (await ok(call('POST', '/api/admin/canned-texts', cm1.headers, { title: 'در صف', body: 'ردیف {ردیف} سفارش {شماره سفارش} ({بسته}، {مبلغ}) در صف است.' }), 201)).text
    const t = (await ok(call('POST', '/api/support/tickets', c.headers, { category: 'not_delivered', orderId: o.id, row: 1, message: 'کی؟' }), 201)).ticket
    expect((await ok(call('GET', `/api/admin/tickets/${t.id}/canned`, agent.headers))).texts).toHaveLength(0)
    expect((await call('POST', `/api/admin/canned-texts/${x.id}/approve`, cm1.headers)).statusCode).toBe(403)
    await ok(call('POST', `/api/admin/canned-texts/${x.id}/approve`, cm2.headers))
    const [txt] = (await ok(call('GET', `/api/admin/tickets/${t.id}/canned`, agent.headers))).texts
    expect(txt.text).toBe(`ردیف 1 سفارش ${o.number} (شارژ ۶۰ سکه Mock Arcade (test)، ۹۰٬۰۰۰ تومان) در صف است.`)
  })
})

describe('attachments', () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)])
  const up = (h: H, id: string, body: Buffer, type = 'image/png') => app.inject({ method: 'POST', url: `/api/support/tickets/${id}/attachments`, headers: { ...h, 'content-type': type, 'x-file-name': encodeURIComponent('اسکرین.png') }, payload: body })

  it('images only (sniffed), scanned, size- and count-limited, served to the owner and permitted staff only', async () => {
    const c = await loginAs(['customer'])
    const t = (await ok(call('POST', '/api/support/tickets', c.headers, { category: 'redemption', message: 'کد کار نمی‌کند' }), 201)).ticket
    const r = await up(c.headers, t.id, PNG)
    expect(r.statusCode, r.body).toBe(201)
    const att = r.json().ticket.messages.at(-1).attachment
    expect(att).toMatchObject({ fileName: 'اسکرین.png', scanStatus: 'clean' })
    // A malformed %-escape in the file name is a plain «image», not a server error.
    const odd = await app.inject({ method: 'POST', url: `/api/support/tickets/${t.id}/attachments`, headers: { ...c.headers, 'content-type': 'image/png', 'x-file-name': '%E0%A4%A' }, payload: PNG })
    expect(odd.statusCode, odd.body).toBe(201)
    expect(odd.json().ticket.messages.at(-1).attachment.fileName).toBe('image')

    expect((await up(c.headers, t.id, Buffer.from('<svg onload=alert(1)>'), 'image/png')).statusCode).toBe(422) // not a PNG
    expect((await up(c.headers, t.id, PNG, 'image/jpeg')).statusCode).toBe(422) // declared type lies
    const eicar = Buffer.concat([PNG, Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*')])
    const bad = await up(c.headers, t.id, eicar)
    expect(bad.statusCode).toBe(422)
    expect(bad.json().details.reason).toBe('ATTACHMENT_INFECTED')
    expect((await up(c.headers, t.id, Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]))).statusCode).toBe(413)
    expect((await app.inject({ method: 'POST', url: `/api/support/tickets/${t.id}/attachments`, headers: { ...c.headers, 'content-type': 'application/pdf' }, payload: PNG })).statusCode).toBe(415)
    for (let i = 0; i < 2; i++) expect((await up(c.headers, t.id, PNG)).statusCode).toBe(201) // 2 clean + 1 infected + 2 = 5
    expect((await up(c.headers, t.id, PNG)).statusCode).toBe(409)

    const get = (h: H) => app.inject({ method: 'GET', url: `/api/support/attachments/${att.id}`, headers: h })
    const mine = await get(c.headers)
    expect(mine.statusCode).toBe(200)
    expect(mine.headers['content-type']).toBe('image/png')
    expect(mine.headers['content-disposition']).toBe('attachment')
    expect(mine.rawPayload.equals(PNG)).toBe(true)
    expect((await get((await loginAs(['customer'])).headers)).statusCode).toBe(404)
    expect((await get((await loginAs(['support_agent'])).headers)).statusCode).toBe(200)
    expect((await get((await loginAs(['pricing_manager'])).headers)).statusCode).toBe(404) // not the support desk
  })
})
