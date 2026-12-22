// BIXY-07 operations (PRD §9 overview, §12 monitoring, §15.8 emergency pause, §14 phase 0 launch gate):
// emergency switches, deduplicated operational alerts and their sweep, overview figures, margin report, launch gate.
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import { LAUNCH_VENDOR_KINDS, ROLE_PERMISSIONS, isSupportDesk, type Permission, type Role } from '@bixyshop/shared'
import type { Config } from '../../config'
import type { Db, DbLike } from '../../db/client'
import { appSettings, notifications, opsAlerts, userRoles, users, vendorOnboarding } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'

export const TEHRAN = 'Asia/Tehran'

// ---- Tehran calendar ----------------------------------------------------------------------------------------

/** YYYY-MM-DD of `d` in Tehran (Iran has no DST since 2022, but Intl handles it either way). */
export const tehranDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TEHRAN, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** Inclusive Tehran date range of a report: explicit from/to win, else today / last 7 / last 30 days. */
export function reportRange(q: { from?: string; to?: string; range?: 'today' | 'week' | 'month' }, now = new Date()) {
  const today = tehranDay(now)
  const back = q.range === 'week' ? 6 : q.range === 'month' ? 29 : 0
  const to = q.to ?? today
  const from = q.from ?? (q.to ? q.to : addDays(today, -back))
  if (from > to || Date.parse(to) - Date.parse(from) > 366 * 86_400_000) throw new AppError('VALIDATION_FAILED', { details: { reason: 'RANGE_INVALID' } })
  return { from, to }
}
/** SQL: `col` falls on a Tehran day within [from, to]. */
const inRange = (col: string, r: { from: string; to: string }) => sql`(${sql.raw(col)} at time zone ${TEHRAN})::date between ${r.from}::date and ${r.to}::date`

// ---- emergency switches and future modules ------------------------------------------------------------------

export interface OpsSwitches {
  referral: boolean
  loyalty: boolean
  salePaused: boolean
  checkoutPaused: boolean
}
const SWITCHES_KEY = 'ops_switches'
const SWITCHES_OFF: OpsSwitches = { referral: false, loyalty: false, salePaused: false, checkoutPaused: false }

export async function opsSwitches(db: DbLike): Promise<OpsSwitches & { updatedAt: string | null }> {
  const [r] = await db.select().from(appSettings).where(eq(appSettings.key, SWITCHES_KEY))
  return { ...SWITCHES_OFF, ...((r?.value ?? {}) as Partial<OpsSwitches>), updatedAt: r?.updatedAt.toISOString() ?? null }
}

/** Store, quote and checkout gate (`checkoutOpen` of the catalog gate): production needs the env gate; a sale pause closes it everywhere. */
export async function saleOpen(db: DbLike, cfg: Config) {
  return (cfg.NODE_ENV !== 'production' || cfg.PRODUCTION_CHECKOUT_ENABLED) && !(await opsSwitches(db)).salePaused
}

/** New orders and payment starts. Callbacks, verification, fulfilment and refunds of paid orders are never paused. */
export async function assertCheckoutOpen(db: DbLike) {
  const s = await opsSwitches(db)
  if (s.salePaused || s.checkoutPaused) throw new AppError('CHECKOUT_PAUSED', { details: { salePaused: s.salePaused, checkoutPaused: s.checkoutPaused } })
}

export async function setSwitches(db: Db, actor: { id: string; ipHash: string | null }, body: Partial<OpsSwitches> & { reason: string }) {
  // C8: referral and loyalty have no business rules yet, so they cannot be switched on.
  if (body.referral || body.loyalty) throw new AppError('CONFLICT', { details: { reason: 'RULES_UNDEFINED' } })
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bixyshop:ops_switches'))`)
    const { updatedAt: _u, ...before } = await opsSwitches(tx)
    const after: OpsSwitches = { ...before }
    for (const k of ['salePaused', 'checkoutPaused'] as const) if (body[k] !== undefined) after[k] = body[k]!
    await tx
      .insert(appSettings)
      .values({ key: SWITCHES_KEY, value: { ...after }, updatedBy: actor.id })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: { ...after }, updatedBy: actor.id, updatedAt: new Date() } })
    await writeAudit(tx, { actorUserId: actor.id, ipHash: actor.ipHash, action: 'ops.switches.change', targetType: 'setting', targetId: SWITCHES_KEY, metadata: { before, after, reason: body.reason } })
    if (!before.salePaused && after.salePaused) await raiseOpsAlert(tx, { key: `sale_paused:${Date.now()}`, kind: 'sale_paused', severity: 'critical', permission: 'settings', text: `بیکسی‌شاپ: فروش با توقف اضطراری بسته شد. دلیل: ${body.reason}` })
    return opsSwitches(tx)
  })
}

// ---- operational alerts -------------------------------------------------------------------------------------

/** Who an alert is for: a §9 permission, or `desk` for the ticket desk (support agents and super admins). */
export type AlertAudience = Permission | 'desk'
const rolesFor = (a: AlertAudience): Role[] =>
  a === 'desk' ? ['support_agent', 'super_admin'] : (Object.keys(ROLE_PERMISSIONS) as Role[]).filter((r) => r !== 'customer' && ROLE_PERMISSIONS[r].includes(a))
export const seesAlert = (a: string, roles: readonly string[], perms: readonly string[]) => (a === 'desk' ? isSupportDesk(roles) : perms.includes(a))

/**
 * One alert per event: a repeated event (next sweep, a second replica) hits the unique dedupe key and does nothing.
 * Critical alerts also reach the staff holding the permission (in-app + SMS through the outbox, after commit).
 */
export async function raiseOpsAlert(tx: DbLike, a: { key: string; kind: string; severity?: 'info' | 'warn' | 'critical'; permission: AlertAudience; text: string; subjectType?: string; subjectId?: string }): Promise<boolean> {
  const severity = a.severity ?? 'warn'
  const [row] = await tx
    .insert(opsAlerts)
    .values({ dedupeKey: a.key, kind: a.kind, severity, permission: a.permission, text: a.text, subjectType: a.subjectType ?? null, subjectId: a.subjectId ?? null })
    .onConflictDoNothing({ target: opsAlerts.dedupeKey })
    .returning()
  if (!row) return false
  let notified = 0
  if (severity === 'critical') {
    const to = await tx.selectDistinct({ id: users.id }).from(userRoles).innerJoin(users, eq(users.id, userRoles.userId)).where(and(inArray(userRoles.role, rolesFor(a.permission)), eq(users.status, 'active')))
    if (to.length) await tx.insert(notifications).values(to.map((u) => ({ userId: u.id, kind: 'ops_alert', body: a.text })))
    notified = to.length
  }
  await writeAudit(tx, { action: 'ops.alert', targetType: 'ops_alert', targetId: row.id, metadata: { kind: a.kind, severity, subjectType: a.subjectType ?? null, subjectId: a.subjectId ?? null, notified } })
  return true
}

/** Open tickets past their first-response deadline that count as a backlog (staff-hours SLA of BIXY-06). */
export const SUPPORT_BACKLOG_AT = 5
/** A payment the provider has not answered for this long is a payment incident (reconciliation keeps retrying). */
const PAYMENT_UNKNOWN_MS = 15 * 60_000

/**
 * Every minute (server.ts), after the order sweep: stale rates, low stock, providers down, support backlog, paid rows
 * past their ETA and payments the provider has not answered. Idempotent: each event has its own dedupe key.
 */
export async function sweepOps(db: Db, now = new Date()) {
  const day = tehranDay(now)
  const alerts: Parameters<typeof raiseOpsAlert>[1][] = []

  const stale = await db.execute<{ id: string; name: string; pause: boolean; last: string | null }>(sql`
    select s.id, s.name, s.pause_when_stale as pause,
      (select v.id::text from fx_rate_versions v where v.series_id = s.id and v.status = 'published' order by v.published_at desc limit 1) as last
    from fx_series s
    where coalesce((select max(v.published_at) from fx_rate_versions v where v.series_id = s.id and v.status = 'published'), '-infinity'::timestamptz)
      < ${now.toISOString()}::timestamptz - make_interval(hours => s.stale_after_hours)`)
  for (const s of stale.rows)
    alerts.push({ key: `fx_stale:${s.id}:${s.last ?? 'none'}`, kind: 'fx_stale', severity: s.pause ? 'critical' : 'warn', permission: 'rates', subjectType: 'fx_series', subjectId: s.id, text: `بیکسی‌شاپ: نرخ «${s.name}» کهنه شده است${s.pause ? '؛ فروش بسته‌های آن متوقف است' : ''}. نرخ تازه ثبت کنید.` })

  // Same stock as the sale gate: batches of the approved supplier that have not expired.
  const low = await db.execute<{ id: string; label: string; game: string; n: number; at: number }>(sql`
    select p.id, p.label, g.name_en as game, p.low_stock_threshold as at,
      coalesce((select sum(b.units_available) from supplier_batches b where b.package_id = p.id
        and b.supplier_id = (select pr.supplier_id from publisher_policy_reviews pr where pr.package_id = p.id and pr.status = 'approved' order by pr.decided_at desc limit 1)
        and (b.expires_at is null or b.expires_at > ${now.toISOString()}::timestamptz)), 0)::int as n
    from packages p join games g on g.id = p.game_id
    where p.listed and p.available and not g.is_demo and g.status = 'published'`)
  for (const p of low.rows.filter((r) => r.n <= r.at))
    alerts.push({ key: `low_stock:${p.id}:${day}`, kind: 'low_stock', severity: p.n === 0 ? 'critical' : 'warn', permission: 'edit', subjectType: 'package', subjectId: p.id, text: `بیکسی‌شاپ: موجودی «${p.label}» ${p.game} به ${p.n.toLocaleString('fa-IR')} رسید.` })

  const down = await db.execute<{ provider: string; kind: string; status: string; at: string }>(sql`select provider, kind, status::text, checked_at::text as at from provider_health where status in ('down', 'degraded')`)
  for (const p of down.rows)
    alerts.push({ key: `provider:${p.provider}:${p.status}:${day}`, kind: 'provider_down', severity: p.status === 'down' ? 'critical' : 'warn', permission: 'settings', subjectType: 'provider', subjectId: p.provider, text: `بیکسی‌شاپ: سرویس ${p.kind} (${p.provider}) ${p.status === 'down' ? 'قطع' : 'کند'} است.` })

  const [backlog] = (
    await db.execute<{ n: number }>(sql`select count(*)::int as n from support_tickets where status in ('OPEN', 'WAITING_FOR_STAFF', 'ESCALATED') and first_responded_at is null and first_response_due_at < ${now.toISOString()}::timestamptz`)
  ).rows
  if ((backlog?.n ?? 0) >= SUPPORT_BACKLOG_AT)
    alerts.push({ key: `support_backlog:${day}:${new Intl.DateTimeFormat('en-GB', { timeZone: TEHRAN, hour: '2-digit', hourCycle: 'h23' }).format(now)}`, kind: 'support_backlog', permission: 'desk', text: `بیکسی‌شاپ: ${backlog!.n.toLocaleString('fa-IR')} تیکت از مهلت اولین پاسخ گذشته‌اند.` })

  const overdue = await db.execute<{ id: string; number: number; line_no: number }>(sql`
    select l.id, o.number, l.line_no from order_lines l join orders o on o.id = l.order_id
    where l.status in ('queued', 'in_progress') and l.alerted_at is not null`)
  for (const l of overdue.rows)
    alerts.push({ key: `overdue:${l.id}`, kind: 'fulfillment_overdue', permission: 'fulfil', subjectType: 'order', subjectId: String(l.number), text: `بیکسی‌شاپ: ردیف ${l.line_no} سفارش ${l.number} از زمان تحویل گذشته است.` })

  const unknown = await db.execute<{ id: string; number: number | null; ref: string }>(sql`
    select p.id, o.number, p.merchant_ref as ref from payments p left join orders o on o.id = p.order_id
    where p.status = 'unknown' and p.updated_at < ${new Date(now.getTime() - PAYMENT_UNKNOWN_MS).toISOString()}::timestamptz`)
  for (const p of unknown.rows)
    alerts.push({ key: `payment_unknown:${p.id}`, kind: 'payment_incident', severity: 'critical', permission: 'finance', subjectType: p.number ? 'order' : 'payment', subjectId: p.number ? String(p.number) : p.id, text: `بیکسی‌شاپ: ${p.number ? `پرداخت سفارش ${p.number}` : `شارژ کیف پول ${p.ref}`} از درگاه پاسخی ندارد؛ تطبیق را بررسی کنید.` })

  let raised = 0
  for (const a of alerts) if (await db.transaction((tx) => raiseOpsAlert(tx, a))) raised++
  return { raised }
}

// ---- launch gate ------------------------------------------------------------------------------------------------

export type GateStatus = 'PASS' | 'FAIL' | 'BLOCKED'
export interface LaunchGateItem {
  id: string
  status: GateStatus
  detail: string
}

/**
 * The production launch gate (IMPLEMENTATION_DECISIONS: CLOSED by default). Open only when every item passes.
 * Items that depend on code that does not exist yet (live adapters, CAPTCHA) stay BLOCKED whatever the matrix says,
 * so no database row can open the gate on its own.
 */
export async function launchGate(db: DbLike, cfg: Config): Promise<{ open: boolean; items: LaunchGateItem[] }> {
  const vendors = await db.select().from(vendorOnboarding).where(eq(vendorOnboarding.status, 'approved'))
  const items: LaunchGateItem[] = []
  for (const kind of [...LAUNCH_VENDOR_KINDS, 'supplier'] as const) {
    const v = vendors.find((x) => x.kind === kind && x.iranE2eTestedAt && x.contractRef && x.evidenceRef && x.approvedBy && x.approvedBy !== x.proposedBy)
    items.push({ id: `vendor:${kind}`, status: v ? 'PASS' : 'BLOCKED', detail: v ? `${v.name} (contract ${v.contractRef})` : 'no approved, contracted, Iran-tested vendor in the onboarding matrix' })
  }
  items.push(
    { id: 'adapter:payment', status: 'BLOCKED', detail: 'ZarinPal / NextPay contracts are disabled stubs; LIVE_PAYMENT_ENABLED is refused by config' },
    { id: 'adapter:sms', status: 'BLOCKED', detail: 'only the mock SMS provider exists; LIVE_SMS_ENABLED is refused until a vendor adapter and a CAPTCHA/proof-of-work (F-06) exist; the adapter must pass SmsMessage.ref as the idempotency id (the outbox job is at-least-once)' },
    { id: 'adapter:kyc', status: 'BLOCKED', detail: 'no KYC vendor adapter (Zohal, Finnotech, api.ir are candidates); production sends every request to staff review' },
    { id: 'legal', status: 'BLOCKED', detail: 'terms, privacy, refund and delivery pages are drafts awaiting Iran-specific legal review' },
    { id: 'restore-drill', status: 'BLOCKED', detail: 'encrypted backup/restore was drilled on a local mock stack only; production RPO/RTO are not approved (docs/RELEASE.md)' },
    { id: 'config', status: cfg.NODE_ENV === 'production' && cfg.PRODUCTION_CHECKOUT_ENABLED ? 'PASS' : 'BLOCKED', detail: `NODE_ENV=${cfg.NODE_ENV}, PRODUCTION_CHECKOUT_ENABLED=${cfg.PRODUCTION_CHECKOUT_ENABLED}` },
  )
  return { open: items.every((i) => i.status === 'PASS'), items }
}

export const openAlertsFor = async (db: DbLike, roles: readonly string[], perms: readonly string[]) =>
  (await db.select().from(opsAlerts).where(isNull(opsAlerts.acknowledgedAt)).orderBy(sql`${opsAlerts.createdAt} desc`).limit(200)).filter((a) => seesAlert(a.permission, roles, perms))

export { inRange }
