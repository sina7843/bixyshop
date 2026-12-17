// BIXY-06 support routes (PRD §8, §11, §18.5). Customers see only their own tickets and never internal notes;
// order-linked details need a session. Staff need `view` plus a desk role (D9: no separate ticket permission, so
// SUPPORT_DESK_ROLES gates the desk); a colleague sees the unassigned queue and their own tickets, `assign` sees and
// reassigns all. The agent's view of a customer (member or guest) and order is a summary: masked phone and email
// (canOnCustomer fullPhone), KYC level only, rows and customer-visible history; never identifiers,
// codes, national code or payment references. Support cannot approve KYC, refunds, prices or deliveries here.
import { createHash } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm'
import {
  ATTACHMENTS_PER_TICKET,
  ATTACHMENT_MAX_BYTES,
  LINE_STATUS_FA,
  SUPPORT_FAQ,
  TICKET_ACTIVE,
  TICKET_CATEGORY_FA,
  TICKET_STAFF_TURN,
  TICKET_STATUS_FA,
  adminTicketsQuery,
  canOnCustomer,
  cannedBodyValid,
  cannedCreateBody,
  contactBody,
  inSupportHours,
  initialPriority,
  isPriority,
  normalizeIranMobile,
  permissionsFor,
  slaDeadlines,
  staffMessageBody,
  supportPolicyBody,
  ticketAssignBody,
  ticketCreateBody,
  ticketMessageBody,
  ticketPatchBody,
  ticketsQuery,
  isSupportDesk,
  type Permission,
  type TicketCategory,
} from '@bixyshop/shared'
import type { DbLike } from '../../db/client'
import { appSettings, cannedTexts, notifications, orderEvents, orderLines, orders, supportAlerts, supportAttachments, supportMessages, supportTickets, userRoles, users } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { enforceRateLimit } from '../../core/rate-limit'
import { requireAuth, requirePermission } from '../../core/auth-hooks'
import { adminPhone } from '../admin'
import { eventTitle } from '../orders'
import { customerLevel } from '../kyc/service'
import { supportAdapterFor, type SupportAdapter } from './adapter'
import { applyChatEvent, customerMessage, isFinal, lockTicket, moveTicket, openTicket, raiseAlert, staffMessage, supportPolicy, type TicketRow } from './service'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuidParam = (v: unknown) => {
  const s = String(v ?? '')
  if (!UUID.test(s)) throw new AppError('NOT_FOUND')
  return s
}
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null
const PAGE = 20

/** Images only, recognised by their first bytes (the declared type must match). */
function sniff(b: Buffer): string | null {
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  return null
}
/**
 * Malware-scan boundary. Mock scanner: flags the EICAR test string. ponytail: a real deployment plugs a scanner
 * (e.g. ClamAV clamd) in here; files stay `pending` and are never served until it answers `clean`.
 */
export const scanAttachment = (b: Buffer): 'clean' | 'infected' => (b.includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE') ? 'infected' : 'clean')

/** A guest's contact as support may see it: the same fullPhone rule as members; emails masked the same way. */
function guestContactFor(contact: string, p: readonly Permission[]) {
  const phone = normalizeIranMobile(contact)
  if (phone) return adminPhone(phone, p)
  if (canOnCustomer(p, 'fullPhone')) return contact
  const [local = '', domain = ''] = contact.split('@')
  return `${local.slice(0, 1)}***@${domain}`
}

const decodeName = (v: unknown) => {
  try {
    return decodeURIComponent(String(v ?? 'image'))
  } catch {
    return 'image'
  }
}

/** Contact-form subjects of the design → PRD categories. */
const CONTACT_CATEGORY: Record<string, TicketCategory> = { 'پرداخت و کیف پول': 'payment', 'احراز هویت': 'kyc' }

async function names(db: DbLike, ids: (string | null | undefined)[]) {
  const list = [...new Set(ids.filter((x): x is string => !!x))]
  const rows = list.length ? await db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, list)) : []
  return new Map(rows.map((r) => [r.id, r.name ?? 'همکار']))
}

function ticketSummary(t: TicketRow, orderNo: number | null) {
  return {
    id: t.id,
    number: t.number,
    subject: t.subject,
    category: t.category,
    categoryFa: TICKET_CATEGORY_FA[t.category as TicketCategory] ?? t.category,
    status: t.status,
    statusFa: TICKET_STATUS_FA[t.status],
    channel: t.channel,
    orderRef: orderNo ? String(orderNo) : null,
    rowRef: t.rowNo ? String(t.rowNo) : null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  }
}

async function orderNumbers(db: DbLike, ts: TicketRow[]) {
  const ids = [...new Set(ts.map((t) => t.orderId).filter((x): x is string => !!x))]
  const rows = ids.length ? await db.select({ id: orders.id, number: orders.number }).from(orders).where(inArray(orders.id, ids)) : []
  return new Map(rows.map((r) => [r.id, r.number]))
}

/** The order as support may see it: rows and customer-visible history only. */
async function orderSummary(db: DbLike, orderId: string) {
  const [o] = await db.select().from(orders).where(eq(orders.id, orderId))
  if (!o) return null
  const lines = await db.select().from(orderLines).where(eq(orderLines.orderId, o.id)).orderBy(asc(orderLines.lineNo))
  const evs = await db
    .select()
    .from(orderEvents)
    .where(and(eq(orderEvents.orderId, o.id), eq(orderEvents.customerVisible, true)))
    .orderBy(asc(orderEvents.createdAt), asc(orderEvents.id))
  const who = await names(db, lines.map((l) => l.assigneeId))
  const lineNo = new Map(lines.map((l) => [l.id, l.lineNo]))
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    createdAt: o.createdAt.toISOString(),
    totalIrr: o.totalIrr.toString(),
    lines: lines.map((l) => ({ lineNo: l.lineNo, label: l.label, gameName: l.gameName, status: l.status, statusFa: LINE_STATUS_FA[l.status], assignee: l.assigneeId ? (who.get(l.assigneeId) ?? 'همکار') : null })),
    events: evs.map((e) => ({ titleFa: eventTitle(e, e.lineId ? (lineNo.get(e.lineId) ?? null) : null), at: e.createdAt.toISOString() })),
  }
}

async function messagesOf(db: DbLike, t: TicketRow, staff: boolean) {
  const rows = await db
    .select()
    .from(supportMessages)
    .where(and(eq(supportMessages.ticketId, t.id), staff ? undefined : eq(supportMessages.internal, false)))
    .orderBy(asc(supportMessages.createdAt), asc(supportMessages.id))
  const who = await names(db, rows.map((m) => (m.author === 'staff' ? m.authorUserId : null)))
  const atts = rows.some((m) => m.attachmentId)
    ? await db
        .select({ id: supportAttachments.id, fileName: supportAttachments.fileName, scanStatus: supportAttachments.scanStatus })
        .from(supportAttachments)
        .where(inArray(supportAttachments.id, rows.map((m) => m.attachmentId).filter((x): x is string => !!x)))
    : []
  return rows.map((m) => ({
    id: m.id,
    author: m.author,
    name: m.author === 'staff' ? `${(m.authorUserId ? who.get(m.authorUserId) : m.authorName) ?? 'همکار'}، پشتیبانی` : null,
    internal: m.internal,
    body: m.body,
    attachment: m.attachmentId ? (atts.find((a) => a.id === m.attachmentId) ?? null) : null,
    source: m.source,
    createdAt: m.createdAt.toISOString(),
  }))
}

export async function supportRoutes(app: FastifyInstance): Promise<void> {
  const adapter: SupportAdapter = supportAdapterFor(app.config)
  const auth = { preHandler: requireAuth }
  const view = { preHandler: requirePermission('view') }
  // Ticket desk: iew + a support role (rbac.ts SUPPORT_DESK_ROLES); other staff roles get 403.
  const desk = { preHandler: [requirePermission('view'), async (req: FastifyRequest) => { if (!isSupportDesk(req.session!.user.roles)) throw new AppError('FORBIDDEN') }] }
  const me = (req: FastifyRequest) => req.session!.user.id
  const perms = (req: FastifyRequest) => req.session!.user.permissions as readonly Permission[]

  // ---- public: FAQ, hours, chat widget ---------------------------------------------------------------------

  app.get('/api/support/info', async () => {
    const p = await supportPolicy(app.db)
    return { faq: SUPPORT_FAQ, hours: { ...p.hours, note: p.note, open: inSupportHours(p.hours, new Date()) }, categories: Object.entries(TICKET_CATEGORY_FA).map(([value, label]) => ({ value, label })) }
  })

  /** Widget config for the browser (provider key from config, signed identity for members); null = use the ticket form. */
  app.get('/api/support/chat', async (req) => {
    const s = req.session
    const user = s && s.kind === 'customer' ? { id: s.user.id, phoneE164: s.user.phoneE164, displayName: s.user.displayName } : null
    return { chat: adapter.widget(user) }
  })

  /** Offline / guest message from the contact page: a durable ticket with a tracking number. */
  app.post('/api/support/contact', async (req, reply) => {
    await enforceRateLimit(app.db, `contact:ip:${req.ipHash ?? 'none'}`, { limit: 5, windowSeconds: 3600 })
    const b = contactBody.parse(req.body)
    const phone = normalizeIranMobile(b.contact)
    const email = /^[^\s@]{1,64}@[^\s@]{1,100}\.[a-z]{2,}$/i.test(b.contact) ? b.contact.toLowerCase() : null
    if (!phone && !email) throw new AppError('VALIDATION_FAILED', { details: { fields: { contact: 'mobile or email' } } })
    // Second bucket per contact: rotating IPs cannot flood one number/address (the contact is unverified; no CAPTCHA yet).
    await enforceRateLimit(app.db, `contact:to:${createHash('sha256').update(phone ?? email!).digest('hex').slice(0, 32)}`, { limit: 3, windowSeconds: 3600 })
    const userId = req.session?.kind === 'customer' ? req.session.user.id : null
    const category = CONTACT_CATEGORY[b.subject ?? ''] ?? 'other'
    const t = await app.db.transaction((tx) =>
      openTicket(tx, { userId, guestContact: phone ?? email, guestName: b.name || null, channel: 'contact', category, subject: b.subject ? `${b.subject}: ${b.message.split('\n')[0]}` : b.message.split('\n')[0]!, priority: 'normal', message: { body: b.message, author: 'customer' }, ipHash: req.ipHash }),
    )
    const p = await supportPolicy(app.db)
    return reply.status(201).send({ ticket: { number: t.number, expectedReplyBy: iso(t.firstResponseDueAt), hoursNote: p.note } })
  })

  /** Signed, replay-safe provider webhook (no session). */
  await app.register(async (cb) => {
    cb.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body))
    cb.post('/api/webhooks/support-provider', async (req) => {
      const raw = typeof req.body === 'string' ? req.body : ''
      if (!adapter.verify(req.headers, raw)) {
        req.log.warn({ provider: adapter.name }, 'support webhook refused: bad signature or timestamp')
        throw new AppError('CALLBACK_INVALID')
      }
      let body: unknown
      try {
        body = JSON.parse(raw)
      } catch {
        throw new AppError('VALIDATION_FAILED')
      }
      let applied = 0
      let ticketId: string | null = null
      for (const ev of adapter.map(body)) {
        const r = await applyChatEvent(app.db, adapter.name, ev)
        ticketId = r.ticketId
        if (r.applied) applied++
      }
      req.log.info({ provider: adapter.name, applied }, 'support webhook')
      return { ok: true, applied, ticketId }
    })
  })

  // ---- customer tickets ------------------------------------------------------------------------------------

  const own = async (id: string, userId: string) => {
    const [t] = await app.db.select().from(supportTickets).where(/^\d{1,12}$/.test(id) ? eq(supportTickets.number, Number(id)) : eq(supportTickets.id, uuidParam(id)))
    if (!t || t.userId !== userId) throw new AppError('NOT_FOUND')
    return t
  }
  const customerDto = async (t: TicketRow) => {
    const nums = await orderNumbers(app.db, [t])
    const msgs = await messagesOf(app.db, t, false)
    return {
      ...ticketSummary(t, t.orderId ? (nums.get(t.orderId) ?? null) : null),
      expectedReplyBy: TICKET_STAFF_TURN.includes(t.status) && !t.firstRespondedAt ? iso(t.firstResponseDueAt) : null,
      canReply: !isFinal(t),
      messages: msgs.map(({ internal: _i, source: _s, ...m }) => m),
    }
  }

  app.get('/api/support/tickets', auth, async (req) => {
    const q = ticketsQuery.parse(req.query)
    const closed = inArray(supportTickets.status, ['RESOLVED', 'CLOSED'])
    const mine = eq(supportTickets.userId, me(req))
    const rows = await app.db.select().from(supportTickets).where(and(mine, q.state === 'closed' ? closed : sql`not ${closed}`)).orderBy(desc(supportTickets.updatedAt)).limit(100)
    const [{ open, done }] = (await app.db
      .select({ open: sql<number>`count(*) filter (where ${supportTickets.status} not in ('RESOLVED', 'CLOSED'))::int`, done: sql<number>`count(*) filter (where ${supportTickets.status} in ('RESOLVED', 'CLOSED'))::int` })
      .from(supportTickets)
      .where(mine)) as [{ open: number; done: number }]
    const nums = await orderNumbers(app.db, rows)
    return {
      tickets: rows.map((t) => ({ ...ticketSummary(t, t.orderId ? (nums.get(t.orderId) ?? null) : null), unread: !!t.lastStaffAt && (!t.customerSeenAt || t.lastStaffAt > t.customerSeenAt) })),
      counts: { open, closed: done },
    }
  })

  app.post('/api/support/tickets', auth, async (req, reply) => {
    await enforceRateLimit(app.db, `ticket:user:${me(req)}`, { limit: 10, windowSeconds: 3600 })
    const b = ticketCreateBody.parse(req.body)
    let order: typeof orders.$inferSelect | undefined
    if (b.orderId) {
      ;[order] = await app.db.select().from(orders).where(/^\d+$/.test(b.orderId) ? eq(orders.number, Number(b.orderId)) : eq(orders.id, b.orderId))
      // Never reveal another customer's order: the same answer as an unknown one.
      if (!order || order.userId !== me(req)) throw new AppError('VALIDATION_FAILED', { details: { fields: { orderId: 'unknown order' } } })
    }
    if (b.row && (!order || !(await app.db.select({ id: orderLines.id }).from(orderLines).where(and(eq(orderLines.orderId, order.id), eq(orderLines.lineNo, b.row)))).length))
      throw new AppError('VALIDATION_FAILED', { details: { fields: { row: 'unknown row' } } })
    const first = b.message.split('\n')[0]!
    const t = await app.db.transaction((tx) =>
      openTicket(tx, {
        userId: me(req),
        channel: 'web',
        category: b.category,
        subject: order ? `${TICKET_CATEGORY_FA[b.category]}: ${first}` : first,
        priority: initialPriority(b.category, !!order),
        orderId: order?.id ?? null,
        rowNo: b.row ?? null,
        message: { body: b.message, author: 'customer' },
        ipHash: req.ipHash,
      }),
    )
    return reply.status(201).send({ ticket: await customerDto(t) })
  })

  app.get<{ Params: { id: string } }>('/api/support/tickets/:id', auth, async (req) => {
    const t = await own(req.params.id, me(req))
    const [u] = await app.db.update(supportTickets).set({ customerSeenAt: new Date() }).where(eq(supportTickets.id, t.id)).returning()
    return { ticket: await customerDto(u!), order: t.orderId ? await orderSummary(app.db, t.orderId) : null }
  })

  /** Reply (also reopens a ticket resolved less than REOPEN_DAYS ago). */
  app.post<{ Params: { id: string } }>('/api/support/tickets/:id/messages', auth, async (req, reply) => {
    await enforceRateLimit(app.db, `ticket-msg:user:${me(req)}`, { limit: 30, windowSeconds: 600 })
    const { body } = ticketMessageBody.parse(req.body)
    const t0 = await own(req.params.id, me(req))
    const t = await app.db.transaction(async (tx) => (await customerMessage(tx, (await lockTicket(tx, t0.id))!, { body })).ticket)
    return reply.status(201).send({ ticket: await customerDto(t) })
  })

  /** Screenshot upload (raw image body, `x-file-name`): sniffed, size-limited, scanned; only clean files are kept visible. */
  await app.register(async (up) => {
    for (const type of ['image/png', 'image/jpeg', 'image/webp']) up.addContentTypeParser(type, { parseAs: 'buffer', bodyLimit: ATTACHMENT_MAX_BYTES }, (_req, body, done) => done(null, body))
    up.post<{ Params: { id: string } }>('/api/support/tickets/:id/attachments', { preHandler: requireAuth, bodyLimit: ATTACHMENT_MAX_BYTES }, async (req, reply) => {
      await enforceRateLimit(app.db, `ticket-file:user:${me(req)}`, { limit: 10, windowSeconds: 3600 })
      const buf = Buffer.isBuffer(req.body) ? req.body : null
      const declared = String(req.headers['content-type'] ?? '').split(';')[0]!.trim()
      if (!buf || !buf.length || sniff(buf) !== declared) throw new AppError('VALIDATION_FAILED', { details: { reason: 'ATTACHMENT_TYPE' } })
      const name = (decodeName(req.headers['x-file-name']).replace(/[^\p{L}\p{N}._ -]/gu, '').slice(0, 80) || 'image').trim()
      const t0 = await own(req.params.id, me(req))
      const scan = scanAttachment(buf)
      const out = await app.db.transaction(async (tx) => {
        const t = (await lockTicket(tx, t0.id))!
        if (isFinal(t)) throw new AppError('CONFLICT', { details: { reason: 'TICKET_CLOSED' } })
        const [{ n }] = (await tx.select({ n: count() }).from(supportAttachments).where(eq(supportAttachments.ticketId, t.id))) as [{ n: number }]
        if (n >= ATTACHMENTS_PER_TICKET) throw new AppError('CONFLICT', { details: { reason: 'ATTACHMENT_LIMIT' } })
        const [a] = await tx
          .insert(supportAttachments)
          .values({ ticketId: t.id, uploadedBy: me(req), fileName: name, mime: declared, sizeBytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), scanStatus: scan, data: buf.toString('base64') })
          .returning({ id: supportAttachments.id })
        await writeAudit(tx, { actorUserId: me(req), ipHash: req.ipHash, action: 'support.attachment.upload', targetType: 'support_ticket', targetId: t.id, metadata: { attachmentId: a!.id, size: buf.length, mime: declared, scan } })
        if (scan !== 'clean') return null
        return (await customerMessage(tx, t, { body: `پیوست: ${name}`, attachmentId: a!.id })).ticket
      })
      if (!out) throw new AppError('VALIDATION_FAILED', { details: { reason: 'ATTACHMENT_INFECTED' } })
      return reply.status(201).send({ ticket: await customerDto(out) })
    })
  })

  /** Download: the ticket's customer or a colleague who may see the ticket; clean files only. */
  app.get<{ Params: { id: string } }>('/api/support/attachments/:id', auth, async (req, reply) => {
    const [a] = await app.db.select().from(supportAttachments).where(eq(supportAttachments.id, uuidParam(req.params.id)))
    const [t] = a ? await app.db.select().from(supportTickets).where(eq(supportTickets.id, a.ticketId)) : []
    const s = req.session!
    const staffOk = s.kind === 'staff' && !!s.mfaVerifiedAt && s.user.permissions.includes('view') && isSupportDesk(s.user.roles) && t && canSee(t, s.user.id, s.user.permissions as Permission[])
    if (!a || !t || (t.userId !== s.user.id && !staffOk) || a.scanStatus !== 'clean') throw new AppError('NOT_FOUND')
    return reply.header('content-type', a.mime).header('content-disposition', 'attachment').header('x-content-type-options', 'nosniff').send(Buffer.from(a.data, 'base64'))
  })

  // ---- staff -----------------------------------------------------------------------------------------------

  /** Scoped queue: unassigned + own; `assign` sees every ticket. */
  const canSee = (t: TicketRow, userId: string, p: readonly Permission[]) => p.includes('assign') || !t.assigneeId || t.assigneeId === userId
  const scope = (req: FastifyRequest) => (perms(req).includes('assign') ? undefined : or(isNull(supportTickets.assigneeId), eq(supportTickets.assigneeId, me(req))))
  const staffTicket = async (req: FastifyRequest, id: string) => {
    const [t] = await app.db.select().from(supportTickets).where(/^\d{1,12}$/.test(id) ? eq(supportTickets.number, Number(id)) : eq(supportTickets.id, uuidParam(id)))
    if (!t || !canSee(t, me(req), perms(req))) throw new AppError('NOT_FOUND')
    return t
  }
  const TAB: Record<string, (req: FastifyRequest) => SQL | undefined> = {
    unanswered: () => inArray(supportTickets.status, [...TICKET_STAFF_TURN]),
    mine: (req) => and(eq(supportTickets.assigneeId, me(req)), inArray(supportTickets.status, [...TICKET_ACTIVE])),
    waiting: () => eq(supportTickets.status, 'WAITING_FOR_CUSTOMER'),
    closed: () => inArray(supportTickets.status, ['RESOLVED', 'CLOSED']),
    all: () => undefined,
  }

  app.get('/api/admin/tickets', desk, async (req) => {
    const q = adminTicketsQuery.parse(req.query)
    const p = perms(req)
    const phone = q.customer ? normalizeIranMobile(q.customer) : null
    const term = q.q?.trim()
    const search = term
      ? or(
          ilike(supportTickets.subject, `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`),
          /^\d{1,12}$/.test(term) ? or(eq(supportTickets.number, Number(term)), sql`${supportTickets.orderId} = (select id from orders where number = ${Number(term)})`) : undefined,
          normalizeIranMobile(term) ? sql`${supportTickets.userId} = (select id from users where phone_e164 = ${normalizeIranMobile(term)})` : undefined,
        )
      : undefined
    const base = and(scope(req), phone ? sql`${supportTickets.userId} = (select id from users where phone_e164 = ${phone})` : undefined, search)
    const where = and(base, TAB[q.tab]!(req))
    const rows = await app.db
      .select({ t: supportTickets, phone: users.phoneE164 })
      .from(supportTickets)
      .leftJoin(users, eq(users.id, supportTickets.userId))
      .where(where)
      .orderBy(desc(sql`${supportTickets.priority} in ('urgent', 'high')`), asc(supportTickets.firstResponseDueAt), desc(supportTickets.updatedAt))
      .limit(PAGE)
      .offset((q.page - 1) * PAGE)
    const [{ n }] = (await app.db.select({ n: count() }).from(supportTickets).where(where)) as [{ n: number }]
    const counts = Object.fromEntries(await Promise.all(['unanswered', 'mine', 'waiting', 'closed'].map(async (k) => [k, ((await app.db.select({ n: count() }).from(supportTickets).where(and(base, TAB[k]!(req)))) as [{ n: number }])[0].n])))
    const nums = await orderNumbers(app.db, rows.map((r) => r.t))
    const who = await names(app.db, rows.map((r) => r.t.assigneeId))
    const now = new Date()
    return {
      tickets: rows.map(({ t, phone: ph }) => ({
        ...ticketSummary(t, t.orderId ? (nums.get(t.orderId) ?? null) : null),
        priority: t.priority,
        phone: ph ? adminPhone(ph, p) : t.guestContact ? guestContactFor(t.guestContact, p) : null,
        assignee: t.assigneeId ? { id: t.assigneeId, name: who.get(t.assigneeId) ?? 'همکار', me: t.assigneeId === me(req) } : null,
        firstResponseDueAt: iso(t.firstResponseDueAt),
        overdue: TICKET_STAFF_TURN.includes(t.status) && !t.firstRespondedAt && !!t.firstResponseDueAt && t.firstResponseDueAt <= now,
        unread: TICKET_STAFF_TURN.includes(t.status),
      })),
      page: q.page,
      pages: Math.max(1, Math.ceil(n / PAGE)),
      total: n,
      counts,
    }
  })

  /** Read-only: alerts are acknowledged by an explicit POST (below), never as a side effect of viewing. */
  app.get<{ Params: { id: string } }>('/api/admin/tickets/:id', desk, async (req) => {
    const p = perms(req)
    const t = await staffTicket(req, req.params.id)
    const [u] = t.userId ? await app.db.select().from(users).where(eq(users.id, t.userId)) : []
    const [{ n }] = t.userId ? ((await app.db.select({ n: count() }).from(supportTickets).where(eq(supportTickets.userId, t.userId))) as [{ n: number }]) : [{ n: 0 }]
    const nums = await orderNumbers(app.db, [t])
    const who = await names(app.db, [t.assigneeId])
    return {
      ticket: {
        ...ticketSummary(t, t.orderId ? (nums.get(t.orderId) ?? null) : null),
        priority: t.priority,
        assignee: t.assigneeId ? { id: t.assigneeId, name: who.get(t.assigneeId) ?? 'همکار', me: t.assigneeId === me(req) } : null,
        firstResponseDueAt: iso(t.firstResponseDueAt),
        resolutionDueAt: iso(t.resolutionDueAt),
        firstRespondedAt: iso(t.firstRespondedAt),
        escalatedAt: iso(t.escalatedAt),
        incident: !!t.incidentEventId,
        messages: await messagesOf(app.db, t, true),
      },
      customer: u
        ? { id: u.id, name: u.displayName, phone: adminPhone(u.phoneE164, p), level: await customerLevel(app.db, u.id), tickets: n }
        : { id: null, name: t.guestName, phone: t.guestContact ? guestContactFor(t.guestContact, p) : null, level: null, tickets: 0 },
      order: t.orderId ? await orderSummary(app.db, t.orderId) : null,
    }
  })

  /** The agent who opens a ticket they may see acknowledges its open alerts (who and when, audited). */
  app.post<{ Params: { id: string } }>('/api/admin/tickets/:id/ack', desk, async (req) => {
    const t = await staffTicket(req, req.params.id)
    const acked = await app.db
      .update(supportAlerts)
      .set({ acknowledgedBy: me(req), acknowledgedAt: new Date() })
      .where(and(eq(supportAlerts.ticketId, t.id), isNull(supportAlerts.acknowledgedAt)))
      .returning({ id: supportAlerts.id })
    for (const a of acked) await writeAudit(app.db, { actorUserId: me(req), ipHash: req.ipHash, action: 'support.alert.ack', targetType: 'support_alert', targetId: a.id, metadata: { ticketId: t.id } })
    return { acknowledged: acked.length }
  })

  app.post<{ Params: { id: string } }>('/api/admin/tickets/:id/messages', desk, async (req, reply) => {
    const b = staffMessageBody.parse(req.body)
    const t0 = await staffTicket(req, req.params.id)
    const r = await app.db.transaction(async (tx) => {
      const t = (await lockTicket(tx, t0.id))!
      if (!canSee(t, me(req), perms(req))) throw new AppError('NOT_FOUND')
      const out = await staffMessage(tx, t, { body: b.body, internal: b.internal, authorUserId: me(req) })
      await writeAudit(tx, { actorUserId: me(req), ipHash: req.ipHash, action: b.internal ? 'support.ticket.note' : 'support.ticket.reply', targetType: 'support_ticket', targetId: t.id, metadata: { number: t.number } })
      // The customer hears about a reply in-app and by SMS (never the text itself: it may be long or contain details).
      if (!b.internal && t.userId) await tx.insert(notifications).values({ userId: t.userId, kind: 'ticket_reply', body: `بیکسی‌شاپ: پاسخ تیکت ${t.number} آمد. آن را در پشتیبانی حساب خود ببینید.` })
      return out
    })
    // A guest (contact form, chat without a member) has no account to read the thread: a mobile gets the reply
    // itself by SMS (already masked by staffMessage), capped; an email guest is not reachable until an email
    // provider is approved, which the response says so the agent can tell.
    let notified: 'account' | 'sms' | 'none' = b.internal ? 'none' : t0.userId ? 'account' : 'none'
    const guestPhone = !b.internal && !t0.userId && t0.guestContact ? normalizeIranMobile(t0.guestContact) : null
    if (guestPhone && r.message) {
      const text = r.message.body.length > 280 ? `${r.message.body.slice(0, 280)}…` : r.message.body
      try {
        await app.sms.send({ phoneE164: guestPhone, template: 'ticket_reply_guest', body: `بیکسی‌شاپ، پاسخ پیام ${t0.number}: ${text}` })
        notified = 'sms'
      } catch (err) {
        req.log.warn({ err, ticket: t0.number }, 'guest reply sms failed')
      }
    }
    return reply.status(201).send({ ticket: { id: r.ticket.id, status: r.ticket.status }, notified })
  })

  /** Status and priority (moves per TICKET_TRANSITIONS). Raising a ticket to high/urgent alerts staff once. */
  app.patch<{ Params: { id: string } }>('/api/admin/tickets/:id', desk, async (req) => {
    const b = ticketPatchBody.parse(req.body)
    const t0 = await staffTicket(req, req.params.id)
    const t = await app.db.transaction(async (tx) => {
      const cur = (await lockTicket(tx, t0.id))!
      if (!canSee(cur, me(req), perms(req))) throw new AppError('NOT_FOUND')
      const now = new Date()
      const due = b.priority && b.priority !== cur.priority && !cur.firstRespondedAt ? slaDeadlines(await supportPolicy(tx), b.priority, cur.createdAt) : null
      const patch = { ...(b.priority ? { priority: b.priority } : {}), ...(due ? { firstResponseDueAt: due.firstResponseDueAt, resolutionDueAt: due.resolutionDueAt } : {}) }
      const u = await moveTicket(tx, cur, b.status ?? cur.status, patch, now)
      await writeAudit(tx, { actorUserId: me(req), ipHash: req.ipHash, action: 'support.ticket.update', targetType: 'support_ticket', targetId: cur.id, metadata: { number: cur.number, from: { status: cur.status, priority: cur.priority }, to: { status: u.status, priority: u.priority } } })
      if (b.priority && isPriority(b.priority) && !isPriority(cur.priority))
        await raiseAlert(tx, { key: `ticket:${cur.id}:priority`, kind: 'ticket.priority', text: `بیکسی‌شاپ: تیکت ${cur.number} مهم شد.`, ticketId: cur.id, orderId: cur.orderId, assigneeId: cur.assigneeId })
      if (u.status === 'ESCALATED' && cur.status !== 'ESCALATED')
        await raiseAlert(tx, { key: `ticket:${cur.id}:escalated:${now.getTime()}`, kind: 'ticket.escalated', text: `بیکسی‌شاپ: تیکت ${cur.number} ارجاع شد.`, ticketId: cur.id, orderId: cur.orderId, assigneeId: null })
      return u
    })
    return { ticket: { id: t.id, status: t.status, priority: t.priority } }
  })

  /** Claim (self, when unassigned), release own, or `assign` to/away from a desk colleague (`view` + support role). */
  app.post<{ Params: { id: string } }>('/api/admin/tickets/:id/assign', desk, async (req) => {
    const { staffId } = ticketAssignBody.parse(req.body)
    const p = perms(req)
    const t0 = await staffTicket(req, req.params.id)
    const t = await app.db.transaction(async (tx) => {
      const cur = (await lockTicket(tx, t0.id))!
      const self = staffId === me(req) && !cur.assigneeId
      const release = staffId === null && cur.assigneeId === me(req)
      if (!self && !release && !p.includes('assign')) throw new AppError('FORBIDDEN')
      if (staffId && staffId !== me(req)) {
        const roles = (await tx.select({ role: userRoles.role }).from(userRoles).innerJoin(users, eq(users.id, userRoles.userId)).where(and(eq(userRoles.userId, staffId), eq(users.status, 'active')))).map((r) => r.role)
        if (!permissionsFor(roles).includes('view') || !isSupportDesk(roles)) throw new AppError('VALIDATION_FAILED', { details: { fields: { staffId: 'not a support colleague' } } })
      }
      const [u] = await tx.update(supportTickets).set({ assigneeId: staffId, updatedAt: new Date() }).where(eq(supportTickets.id, cur.id)).returning()
      await writeAudit(tx, { actorUserId: me(req), ipHash: req.ipHash, action: 'support.ticket.assign', targetType: 'support_ticket', targetId: cur.id, metadata: { number: cur.number, from: cur.assigneeId, to: staffId } })
      return u!
    })
    return { ticket: { id: t.id, assigneeId: t.assigneeId } }
  })

  /** Colleagues for the assignee select. */
  app.get('/api/admin/support/staff', desk, async () => {
    const rows = await app.db.select({ id: users.id, name: users.displayName, role: userRoles.role }).from(userRoles).innerJoin(users, eq(users.id, userRoles.userId)).where(and(inArray(userRoles.role, ['support_agent', 'super_admin']), eq(users.status, 'active')))
    const seen = new Map<string, string>()
    for (const r of rows) seen.set(r.id, r.name ?? 'همکار')
    return { staff: [...seen].map(([id, name]) => ({ id, name })) }
  })

  // ---- alerts (dashboard) ----------------------------------------------------------------------------------

  /** Alerts of tickets the colleague may see (same scope as the queue), plus ticket-less ones. */
  const alertScope = (req: FastifyRequest) =>
    perms(req).includes('assign') ? undefined : or(isNull(supportAlerts.ticketId), isNull(supportTickets.assigneeId), eq(supportTickets.assigneeId, me(req)))
  app.get('/api/admin/support/alerts', desk, async (req) => {
    const rows = (
      await app.db
        .select({ a: supportAlerts })
        .from(supportAlerts)
        .leftJoin(supportTickets, eq(supportTickets.id, supportAlerts.ticketId))
        .where(and(isNull(supportAlerts.acknowledgedAt), alertScope(req)))
        .orderBy(desc(supportAlerts.createdAt))
        .limit(100)
    ).map((r) => r.a)
    return { alerts: rows.map((a) => ({ id: a.id, kind: a.kind, ticketId: a.ticketId, orderId: a.orderId, notified: a.notified, createdAt: a.createdAt.toISOString() })) }
  })

  app.post<{ Params: { id: string } }>('/api/admin/support/alerts/:id/ack', desk, async (req) => {
    const id = uuidParam(req.params.id)
    const [seen] = await app.db.select({ id: supportAlerts.id }).from(supportAlerts).leftJoin(supportTickets, eq(supportTickets.id, supportAlerts.ticketId)).where(and(eq(supportAlerts.id, id), alertScope(req)))
    if (!seen) throw new AppError('NOT_FOUND')
    const [a] = await app.db
      .update(supportAlerts)
      .set({ acknowledgedBy: me(req), acknowledgedAt: new Date() })
      .where(and(eq(supportAlerts.id, id), isNull(supportAlerts.acknowledgedAt)))
      .returning()
    if (!a) throw new AppError('CONFLICT', { details: { reason: 'ALREADY_ACKNOWLEDGED' } })
    await writeAudit(app.db, { actorUserId: me(req), ipHash: req.ipHash, action: 'support.alert.ack', targetType: 'support_alert', targetId: a.id, metadata: { kind: a.kind } })
    return { alert: { id: a.id, acknowledgedAt: iso(a.acknowledgedAt) } }
  })

  // ---- canned replies --------------------------------------------------------------------------------------

  app.get('/api/admin/canned-texts', view, async () => {
    const rows = await app.db.select().from(cannedTexts).orderBy(desc(cannedTexts.createdAt)).limit(200)
    return { texts: rows.map((c) => ({ id: c.id, title: c.title, body: c.body, status: c.status, createdBy: c.createdBy, createdAt: c.createdAt.toISOString() })) }
  })

  app.post('/api/admin/canned-texts', { preHandler: requirePermission('content') }, async (req, reply) => {
    const b = cannedCreateBody.parse(req.body)
    if (!cannedBodyValid(b.body)) throw new AppError('VALIDATION_FAILED', { details: { fields: { body: 'unknown variable or unbalanced braces' } } })
    const [c] = await app.db.insert(cannedTexts).values({ title: b.title, body: b.body, createdBy: me(req) }).returning()
    await writeAudit(app.db, { actorUserId: me(req), ipHash: req.ipHash, action: 'support.canned.create', targetType: 'canned_text', targetId: c!.id, metadata: { title: b.title } })
    return reply.status(201).send({ text: { id: c!.id, status: c!.status } })
  })

  /** Second colleague with `content` (never the author). */
  app.post<{ Params: { id: string } }>('/api/admin/canned-texts/:id/approve', { preHandler: requirePermission('content') }, async (req) => {
    const [c] = await app.db.select().from(cannedTexts).where(eq(cannedTexts.id, uuidParam(req.params.id)))
    if (!c) throw new AppError('NOT_FOUND')
    if (c.createdBy === me(req)) throw new AppError('SEPARATION_OF_DUTIES')
    const [u] = await app.db.update(cannedTexts).set({ status: 'approved', approvedBy: me(req), approvedAt: new Date() }).where(and(eq(cannedTexts.id, c.id), eq(cannedTexts.status, 'pending'))).returning()
    if (!u) throw new AppError('CONFLICT', { details: { reason: 'ALREADY_DECIDED' } })
    await writeAudit(app.db, { actorUserId: me(req), ipHash: req.ipHash, action: 'support.canned.approve', targetType: 'canned_text', targetId: c.id, metadata: { title: c.title } })
    return { text: { id: u.id, status: u.status } }
  })

  /** Approved texts rendered for one ticket (order number, row, package, amount in toman). Inserted, never sent by itself. */
  app.get<{ Params: { id: string } }>('/api/admin/tickets/:id/canned', desk, async (req) => {
    const t = await staffTicket(req, req.params.id)
    const [o] = t.orderId ? await app.db.select().from(orders).where(eq(orders.id, t.orderId)) : []
    const [l] = o && t.rowNo ? await app.db.select().from(orderLines).where(and(eq(orderLines.orderId, o.id), eq(orderLines.lineNo, t.rowNo))) : []
    // {مبلغ}: whole toman (IRR / 10), Persian digits and «٬», never rounded (IRR amounts are multiples of 10 here).
    const amountIrr = l?.lineTotalIrr ?? o?.totalIrr
    const amount = amountIrr !== undefined ? `${(amountIrr / 10n).toLocaleString('fa-IR').replace(/,/g, '٬')} تومان` : ''
    const vars: Record<string, string> = { '{شماره سفارش}': o ? String(o.number) : '', '{ردیف}': t.rowNo ? String(t.rowNo) : '', '{بسته}': l ? `${l.label} ${l.gameName}` : '', '{مبلغ}': amount }
    const rows = await app.db.select().from(cannedTexts).where(eq(cannedTexts.status, 'approved')).orderBy(asc(cannedTexts.title))
    return { texts: rows.map((c) => ({ id: c.id, title: c.title, text: Object.entries(vars).reduce((s, [k, v]) => s.split(k).join(v), c.body) })) }
  })

  // ---- settings --------------------------------------------------------------------------------------------

  app.get('/api/admin/settings/support', view, async () => ({ policy: await supportPolicy(app.db) }))
  app.put('/api/admin/settings/support', { preHandler: requirePermission('settings') }, async (req) => {
    const policy = supportPolicyBody.parse(req.body)
    await app.db
      .insert(appSettings)
      .values({ key: 'support_policy', value: policy as unknown as Record<string, unknown>, updatedBy: me(req) })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: policy as unknown as Record<string, unknown>, updatedBy: me(req), updatedAt: new Date() } })
    await writeAudit(app.db, { actorUserId: me(req), ipHash: req.ipHash, action: 'support.policy.update', targetType: 'app_setting', targetId: 'support_policy', metadata: { hours: policy.hours, firstResponseMinutes: policy.firstResponseMinutes, resolutionHours: policy.resolutionHours } })
    return { policy }
  })

}

