// BIXY-06 support (PRD §8, §18.5): BixyShop-owned tickets with SLA clocks, reopen rules and staff alerts that are
// raised once per event (dedupe key) and delivered in-app + SMS fallback through the notifications outbox.
// Chat conversations from the SupportAdapter are mirrored into native tickets; incidents of orders reach support.
import { and, eq, inArray, isNull, lte, sql } from 'drizzle-orm'
import {
  DEFAULT_SUPPORT_POLICY,
  REOPEN_DAYS,
  TICKET_ACTIVE,
  TICKET_STAFF_TURN,
  bumpPriority,
  canMoveTicket,
  isPriority,
  isValidNationalCode,
  toLatinDigits,
  normalizeIranMobile,
  slaDeadlines,
  supportPolicyBody,
  type SupportPolicy,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from '@bixyshop/shared'
import type { Db, DbLike } from '../../db/client'
import { appSettings, chatProviderLinks, notifications, orderLines, orders, supportAlerts, supportMessages, supportTickets, userRoles, users } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import type { ChatEvent } from './adapter'

export type TicketRow = typeof supportTickets.$inferSelect

export async function supportPolicy(db: DbLike): Promise<SupportPolicy> {
  const [s] = await db.select().from(appSettings).where(eq(appSettings.key, 'support_policy'))
  const parsed = s ? supportPolicyBody.safeParse(s.value) : null
  return parsed?.success ? parsed.data : DEFAULT_SUPPORT_POLICY
}

/**
 * Customers sometimes paste a national code or a card number into a message. Support never needs them (PRD §12:
 * no national ID in chat transcripts), so they are masked before the message is stored.
 */
export function maskSensitive(text: string): string {
  return text
    .replace(/(?<![\d۰-۹])(?:[\d۰-۹][ -]?){15}[\d۰-۹](?![\d۰-۹])/g, (m) => `•••• ${toLatinDigits(m).replace(/\D/g, '').slice(-4)}`)
    // A 10-digit 9… is a mobile written without its 0 (912…), kept; a rare 9-prefixed national code then stays visible.
    .replace(/(?<![\d۰-۹])[\d۰-۹]{10}(?![\d۰-۹])/g, (m) => (!toLatinDigits(m).startsWith('9') && isValidNationalCode(m) ? '••••••••••' : m))
}

export const lockTicket = async (tx: DbLike, id: string) => (await tx.select().from(supportTickets).where(eq(supportTickets.id, id)).for('update'))[0]

/** Support staff who get alerts: the assignee, else every active support agent (super admins when there are none). */
async function alertRecipients(db: DbLike, assigneeId: string | null): Promise<string[]> {
  if (assigneeId) return [assigneeId]
  const pick = async (role: 'support_agent' | 'super_admin') =>
    (await db.select({ id: users.id }).from(userRoles).innerJoin(users, eq(users.id, userRoles.userId)).where(and(eq(userRoles.role, role), eq(users.status, 'active')))).map((r) => r.id)
  const agents = await pick('support_agent')
  return agents.length ? agents : pick('super_admin')
}

/**
 * One staff alert per event: a repeated event (webhook replay, a second sweep, bot and human on the same chat)
 * hits the unique dedupe key and does nothing. New alerts go to the dashboard and to the staff's notifications
 * (in-app + SMS fallback, flushed after commit).
 */
export async function raiseAlert(tx: DbLike, a: { key: string; kind: string; text: string; ticketId?: string | null; orderId?: string | null; assigneeId?: string | null }): Promise<boolean> {
  const [row] = await tx
    .insert(supportAlerts)
    .values({ dedupeKey: a.key, kind: a.kind, ticketId: a.ticketId ?? null, orderId: a.orderId ?? null })
    .onConflictDoNothing({ target: supportAlerts.dedupeKey })
    .returning()
  if (!row) return false
  const to = await alertRecipients(tx, a.assigneeId ?? null)
  if (to.length) await tx.insert(notifications).values(to.map((userId) => ({ userId, kind: 'support_alert', body: a.text, orderId: a.orderId ?? null })))
  await tx.update(supportAlerts).set({ notified: to.length }).where(eq(supportAlerts.id, row.id))
  await writeAudit(tx, { action: 'support.alert', targetType: 'support_alert', targetId: row.id, metadata: { kind: a.kind, ticketId: a.ticketId ?? null, notified: to.length } })
  return true
}

const priorityText = (t: TicketRow) => `بیکسی‌شاپ: تیکت ${t.priority === 'urgent' ? 'فوری' : 'مهم'} ${t.number} ثبت شد. در پنل پشتیبانی پاسخ دهید.`

export interface OpenTicketInput {
  userId: string | null
  guestContact?: string | null
  guestName?: string | null
  channel: 'web' | 'contact' | 'chat'
  category: TicketCategory
  subject: string
  priority: TicketPriority
  orderId?: string | null
  rowNo?: number | null
  message?: { body: string; author: 'customer' | 'system'; source?: string; providerMessageId?: string | null } | null
  actorUserId?: string | null
  ipHash?: string | null
}

/** Creates a ticket (+ first message) with its SLA deadlines; a priority ticket alerts staff once. */
export async function openTicket(tx: DbLike, input: OpenTicketInput, now = new Date()): Promise<TicketRow> {
  const policy = await supportPolicy(tx)
  const due = slaDeadlines(policy, input.priority, now)
  const [t] = await tx
    .insert(supportTickets)
    .values({
      userId: input.userId,
      guestContact: input.guestContact ?? null,
      guestName: input.guestName ?? null,
      channel: input.channel,
      category: input.category,
      subject: maskSensitive(input.subject).slice(0, 120),
      priority: input.priority,
      orderId: input.orderId ?? null,
      rowNo: input.rowNo ?? null,
      firstResponseDueAt: due.firstResponseDueAt,
      resolutionDueAt: due.resolutionDueAt,
      lastCustomerAt: input.message?.author === 'customer' ? now : null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  const ticket = t!
  if (input.message)
    await tx.insert(supportMessages).values({
      ticketId: ticket.id,
      author: input.message.author,
      authorUserId: input.message.author === 'customer' ? input.userId : null,
      body: maskSensitive(input.message.body),
      source: input.message.source ?? 'web',
      providerMessageId: input.message.providerMessageId ?? null,
      createdAt: now,
    })
  await writeAudit(tx, { actorUserId: input.actorUserId ?? input.userId, ipHash: input.ipHash ?? null, action: 'support.ticket.create', targetType: 'support_ticket', targetId: ticket.id, metadata: { number: ticket.number, channel: ticket.channel, category: ticket.category, priority: ticket.priority, orderId: ticket.orderId, rowNo: ticket.rowNo } })
  if (isPriority(ticket.priority)) await raiseAlert(tx, { key: `ticket:${ticket.id}:priority`, kind: 'ticket.priority', text: priorityText(ticket), ticketId: ticket.id, orderId: ticket.orderId })
  return ticket
}

/** Status change through the allowed moves only, conditional on the state read (race-safe). */
export async function moveTicket(tx: DbLike, t: TicketRow, to: TicketStatus, patch: Partial<TicketRow> = {}, now = new Date()): Promise<TicketRow> {
  if (t.status === to && !Object.keys(patch).length) return t
  if (t.status !== to && !canMoveTicket(t.status, to)) throw new AppError('CONFLICT', { details: { reason: 'TICKET_STATE', from: t.status, to } })
  const stamps: Partial<TicketRow> = to === 'RESOLVED' ? { resolvedAt: now } : to === 'CLOSED' ? { closedAt: now } : to === 'ESCALATED' && t.status !== 'ESCALATED' ? { escalatedAt: now } : {}
  const [u] = await tx
    .update(supportTickets)
    .set({ ...stamps, ...patch, status: to, updatedAt: now })
    .where(and(eq(supportTickets.id, t.id), eq(supportTickets.status, t.status)))
    .returning()
  if (!u) throw new AppError('CONFLICT', { details: { reason: 'TICKET_STATE' } })
  return u
}

/** Closed, or resolved longer ago than the reopen window: the customer opens a new ticket instead. */
export const isFinal = (t: TicketRow, now = new Date()) => t.status === 'CLOSED' || (t.status === 'RESOLVED' && (!t.resolvedAt || now.getTime() - t.resolvedAt.getTime() > REOPEN_DAYS * 86_400_000))

/** A resolved ticket within the reopen window starts a new staff turn with fresh SLA clocks. */
async function reopen(tx: DbLike, t: TicketRow, now: Date): Promise<TicketRow> {
  if (isFinal(t, now)) throw new AppError('CONFLICT', { details: { reason: 'TICKET_CLOSED' } })
  const due = slaDeadlines(await supportPolicy(tx), t.priority, now)
  const u = await moveTicket(tx, t, 'WAITING_FOR_STAFF', { resolvedAt: null, escalatedAt: null, firstRespondedAt: null, firstResponseDueAt: due.firstResponseDueAt, resolutionDueAt: due.resolutionDueAt }, now)
  await writeAudit(tx, { actorUserId: t.userId, action: 'support.ticket.reopen', targetType: 'support_ticket', targetId: t.id, metadata: { number: t.number } })
  return u
}

/** A customer message (web or chat): reopens a recently resolved ticket, hands the turn to staff. */
export async function customerMessage(tx: DbLike, t: TicketRow, m: { body: string; source?: string; providerMessageId?: string | null; attachmentId?: string | null }, now = new Date()) {
  if (isFinal(t, now)) throw new AppError('CONFLICT', { details: { reason: 'TICKET_CLOSED' } })
  const [msg] = await tx
    .insert(supportMessages)
    .values({ ticketId: t.id, author: 'customer', authorUserId: t.userId, body: maskSensitive(m.body), source: m.source ?? 'web', providerMessageId: m.providerMessageId ?? null, attachmentId: m.attachmentId ?? null, createdAt: now })
    .onConflictDoNothing()
    .returning()
  if (!msg) return { ticket: t, message: null }
  let cur = t.status === 'RESOLVED' ? await reopen(tx, t, now) : t
  if (cur.status === 'WAITING_FOR_CUSTOMER') cur = await moveTicket(tx, cur, 'WAITING_FOR_STAFF', {}, now)
  const [u] = await tx.update(supportTickets).set({ lastCustomerAt: now, updatedAt: now }).where(eq(supportTickets.id, t.id)).returning()
  return { ticket: u!, message: msg }
}

/** A staff reply (customer-visible) or internal note. A reply stops the first-response clock. */
export async function staffMessage(tx: DbLike, t: TicketRow, m: { body: string; internal: boolean; authorUserId: string | null; authorName?: string | null; source?: string; providerMessageId?: string | null }, now = new Date()) {
  if (t.status === 'CLOSED' || (t.status === 'RESOLVED' && !m.internal)) throw new AppError('CONFLICT', { details: { reason: 'TICKET_CLOSED' } })
  const [msg] = await tx
    .insert(supportMessages)
    .values({ ticketId: t.id, author: 'staff', authorUserId: m.authorUserId, authorName: m.authorName ?? null, internal: m.internal, body: m.internal ? m.body : maskSensitive(m.body), source: m.source ?? 'web', providerMessageId: m.providerMessageId ?? null, createdAt: now })
    .onConflictDoNothing()
    .returning()
  if (!msg) return { ticket: t, message: null }
  if (m.internal) return { ticket: t, message: msg }
  const moved = await moveTicket(tx, t, 'WAITING_FOR_CUSTOMER', { firstRespondedAt: t.firstRespondedAt ?? now, lastStaffAt: now, ...(!t.assigneeId && m.authorUserId ? { assigneeId: m.authorUserId } : {}) }, now)
  return { ticket: moved, message: msg }
}

// ---- live chat (SupportAdapter events) -------------------------------------------------------------------------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Mirrors one chat event into the native ticket of its conversation (created on the first event, so the transcript,
 * the order link and the ownership survive the provider). Replays are inert: the link is unique per conversation,
 * messages are unique per provider message id and the handoff alert per conversation.
 */
export async function applyChatEvent(db: Db, provider: string, ev: ChatEvent, now = new Date()): Promise<{ ticketId: string; applied: boolean }> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`chat:${provider}:${ev.conversationId}`}))`)
    const [link] = await tx.select().from(chatProviderLinks).where(and(eq(chatProviderLinks.provider, provider), eq(chatProviderLinks.conversationId, ev.conversationId)))
    let t: TicketRow
    let created = false
    if (link) t = (await lockTicket(tx, link.ticketId))!
    else {
      // A member is identified only through the signed identity (identity validation on the inbox).
      const id = ev.contact.identifier && UUID.test(ev.contact.identifier) ? ev.contact.identifier : null
      const [u] = id ? await tx.select().from(users).where(and(eq(users.id, id), eq(users.status, 'active'))) : []
      // The order (and row) from the widget are kept only when they are the identified member's own.
      const num = ev.context.order && /^\d{1,12}$/.test(ev.context.order) ? Number(ev.context.order) : null
      const [o] = u && num ? await tx.select().from(orders).where(and(eq(orders.number, num), eq(orders.userId, u.id))) : []
      const rowNo = o && ev.context.row && /^\d{1,2}$/.test(ev.context.row) ? Number(ev.context.row) : null
      const [line] = o && rowNo ? await tx.select({ id: orderLines.id }).from(orderLines).where(and(eq(orderLines.orderId, o.id), eq(orderLines.lineNo, rowNo))) : []
      t = await openTicket(
        tx,
        {
          userId: u?.id ?? null,
          guestName: u ? null : ev.contact.name?.slice(0, 60),
          guestContact: u ? null : ev.contact.phone ? normalizeIranMobile(ev.contact.phone) : null,
          channel: 'chat',
          category: o ? 'not_delivered' : 'other',
          subject: o ? `گفت‌وگوی آنلاین درباره‌ی سفارش ${o.number}` : 'گفت‌وگوی آنلاین',
          priority: 'normal',
          orderId: o?.id ?? null,
          rowNo: line ? rowNo : null,
          message: { body: `گفت‌وگوی آنلاین شروع شد (${provider}).`, author: 'system', source: provider },
        },
        now,
      )
      await tx.insert(chatProviderLinks).values({ provider, conversationId: ev.conversationId, ticketId: t.id, userId: u?.id ?? null })
      created = true
    }

    if (ev.kind === 'conversation') {
      // `open` = a human agent is needed (handoff from the bot or a new chat): alert staff once per conversation.
      if (ev.status === 'open') {
        await raiseAlert(tx, { key: `chat:${provider}:${ev.conversationId}:handoff`, kind: 'chat.handoff', text: `بیکسی‌شاپ: گفت‌وگوی آنلاین تازه (تیکت ${t.number}) منتظر همکار است.`, ticketId: t.id, orderId: t.orderId, assigneeId: t.assigneeId })
        if (t.status === 'RESOLVED') t = await reopen(tx, t, now)
      } else if (ev.status === 'resolved' && TICKET_ACTIVE.includes(t.status)) t = await moveTicket(tx, t, 'RESOLVED', {}, now)
      return { ticketId: t.id, applied: true }
    }
    if (t.status === 'CLOSED') return { ticketId: t.id, applied: false } // a late message on a closed ticket is not mixed in
    const r =
      ev.from === 'customer'
        ? await customerMessage(tx, t, { body: ev.body, source: provider, providerMessageId: ev.messageId }, now).catch((e) => {
            if (e instanceof AppError) return { ticket: t, message: null } // past the reopen window: a new chat opens a new ticket
            throw e
          })
        : await staffMessage(tx, t, { body: ev.body, internal: ev.private, authorUserId: null, authorName: ev.agentName, source: provider, providerMessageId: ev.messageId }, now).catch((e) => {
            if (e instanceof AppError) return { ticket: t, message: null }
            throw e
          })
    return { ticketId: t.id, applied: created || !!r.message }
  })
}

// ---- incidents and SLA sweeper ---------------------------------------------------------------------------------

/**
 * An order incident (incident.* order event: overdue, failed delivery, vault mismatch, verify mismatch) reaches
 * support: one staff alert per event, and an active ticket about that order gets an internal note and urgent
 * priority. Nothing customer-visible is written; the incident stays staff-only.
 */
export async function supportIncident(tx: DbLike, e: { orderId: string; eventId: string; kind: string; lineNo?: number | null }) {
  const [o] = await tx.select({ number: orders.number }).from(orders).where(eq(orders.id, e.orderId))
  if (!o) return
  const row = e.lineNo ? `، ردیف ${e.lineNo}` : ''
  const [t] = await tx
    .select()
    .from(supportTickets)
    .where(and(eq(supportTickets.orderId, e.orderId), inArray(supportTickets.status, [...TICKET_ACTIVE])))
    .orderBy(sql`${supportTickets.createdAt} desc`)
    .limit(1)
    .for('update')
  await raiseAlert(tx, { key: `incident:${e.eventId}`, kind: e.kind, text: `بیکسی‌شاپ: سفارش ${o.number}${row} نیاز به پیگیری دارد (${e.kind}).`, ticketId: t?.id ?? null, orderId: e.orderId, assigneeId: t?.assigneeId ?? null })
  if (t) {
    await tx.insert(supportMessages).values({ ticketId: t.id, author: 'system', internal: true, body: `رخداد سفارش ${o.number}${row}: ${e.kind}`, source: 'system' })
    await tx.update(supportTickets).set({ priority: 'urgent', incidentEventId: e.eventId, updatedAt: new Date() }).where(eq(supportTickets.id, t.id))
  }
}

/**
 * Every minute (server.ts): a missed first-response deadline escalates the ticket (status ESCALATED, priority one
 * step up) and alerts staff once; a missed resolution deadline alerts once; resolved tickets past the reopen
 * window close.
 */
export async function sweepSupport(db: Db, now = new Date()) {
  let escalated = 0
  const firstLate = await db
    .select({ id: supportTickets.id })
    .from(supportTickets)
    .where(and(inArray(supportTickets.status, [...TICKET_STAFF_TURN]), isNull(supportTickets.firstRespondedAt), lte(supportTickets.firstResponseDueAt, now)))
    .limit(100)
  for (const { id } of firstLate)
    await db.transaction(async (tx) => {
      const t = await lockTicket(tx, id)
      if (!t || !TICKET_STAFF_TURN.includes(t.status) || t.firstRespondedAt || !t.firstResponseDueAt || t.firstResponseDueAt > now) return
      const key = `ticket:${t.id}:sla.first_response:${t.firstResponseDueAt.getTime()}`
      const fresh = await raiseAlert(tx, { key, kind: 'sla.first_response', text: `بیکسی‌شاپ: مهلت پاسخ اول تیکت ${t.number} گذشت و ارجاع شد.`, ticketId: t.id, orderId: t.orderId, assigneeId: null })
      if (!fresh) return
      await moveTicket(tx, t, 'ESCALATED', { priority: bumpPriority(t.priority) }, now)
      await writeAudit(tx, { action: 'support.ticket.escalate', targetType: 'support_ticket', targetId: t.id, metadata: { number: t.number, reason: 'sla.first_response', from: t.priority } })
      escalated++
    })
  const resLate = await db
    .select()
    .from(supportTickets)
    .where(
      and(
        inArray(supportTickets.status, [...TICKET_STAFF_TURN]),
        lte(supportTickets.resolutionDueAt, now),
        // Already alerted for this deadline: skip, so old breaches never crowd out new ones.
        sql`not exists (select 1 from support_alerts a where a.ticket_id = ${supportTickets.id} and a.kind = 'sla.resolution' and a.created_at >= ${supportTickets.resolutionDueAt})`,
      ),
    )
    .limit(100)
  for (const t of resLate)
    await db.transaction((tx) =>
      raiseAlert(tx, { key: `ticket:${t.id}:sla.resolution:${t.resolutionDueAt!.getTime()}`, kind: 'sla.resolution', text: `بیکسی‌شاپ: مهلت حل تیکت ${t.number} گذشت.`, ticketId: t.id, orderId: t.orderId, assigneeId: null }),
    )
  const closed = await db
    .update(supportTickets)
    .set({ status: 'CLOSED', closedAt: now, updatedAt: now })
    .where(and(eq(supportTickets.status, 'RESOLVED'), lte(supportTickets.resolvedAt, new Date(now.getTime() - REOPEN_DAYS * 86_400_000))))
    .returning({ id: supportTickets.id })
  return { escalated, closed: closed.length }
}
