// BIXY-04 KYC services: policy versions, the checkout gate (called by the order workflow, never takes payment),
// verification requests with the provider adapter, and the outcome rules shared by the start route and the
// signed provider callback. National codes: keyed hash + last 4 on rows; the full code only encrypted in the
// identity vault while the request is open.
import { hkdfSync } from 'node:crypto'
import { and, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm'
import {
  DEFAULT_LEVELS,
  DEFAULT_LIMITS,
  KYC_WINDOWS,
  OPEN_STATUSES,
  REVIEW_REASONS,
  WINDOW_HOURS,
  type KycDecision,
  type KycLevelConfig,
  type KycLimits,
  type KycPolicyDto,
  type KycRequestDto,
  type KycRequestStatus,
  type KycRuleDto,
  type KycRuleSpec,
  type KycWindow,
  type OutageMode,
  type ProviderResult,
  type QuoteDto,
  type RiskFlagKind,
} from '@bixyshop/shared'
import type { Config } from '../../config'
import type { DbLike } from '../../db/client'
import {
  games,
  kycEvaluations,
  kycExceptions,
  kycExposures,
  kycIdentityVault,
  kycProfiles,
  kycRequests,
  kycReviewDecisions,
  kycRuleSets,
  kycRules,
  notifications,
  packages,
  riskFlags,
  users,
} from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { hmacHex } from '../../core/crypto'
import { decryptSecret, encryptSecret } from '../staff/mfa'
import { evaluateKyc, limitsRules, type ContextLine, type EngineRule, type KycContext } from './engine'

export type RequestRow = typeof kycRequests.$inferSelect

// ---- keys -------------------------------------------------------------------------------------------------

/** ponytail: derived from MFA_ENCRYPTION_KEY like the code vault; a dedicated KYC key + rotation before real identities. */
const derive = (cfg: Config, label: string) =>
  Buffer.from(hkdfSync('sha256', Buffer.from(cfg.MFA_ENCRYPTION_KEY, 'base64'), Buffer.alloc(0), label, 32)).toString('base64')
export const identityKeys = (cfg: Config) => ({ enc: derive(cfg, 'bixyshop:kyc-identity:v1'), hash: derive(cfg, 'bixyshop:kyc-identity-hash:v1') })
export const nationalCodeHash = (cfg: Config, code: string) => hmacHex(identityKeys(cfg).hash, `nc:${code}`)
export const sealNationalCode = (cfg: Config, requestId: string, code: string) => encryptSecret(identityKeys(cfg).enc, requestId, code)
export const openNationalCode = (cfg: Config, requestId: string, enc: string) => decryptSecret(identityKeys(cfg).enc, requestId, enc)

// ---- policy -----------------------------------------------------------------------------------------------

const ruleDto = (r: typeof kycRules.$inferSelect): KycRuleDto => ({
  id: r.id,
  origin: r.origin as KycRuleDto['origin'],
  key: r.key,
  name: r.name,
  enabled: r.enabled,
  priority: r.priority,
  scope: r.scope,
  effectiveFrom: r.effectiveFrom?.toISOString() ?? null,
  effectiveTo: r.effectiveTo?.toISOString() ?? null,
  operator: r.operator as 'AND' | 'OR',
  conditions: r.conditions as KycRuleSpec['conditions'],
  requiredLevel: r.requiredLevel as 1 | 2 | 3,
  action: r.action as KycRuleSpec['action'],
  mandatory: r.mandatory,
  message: r.message,
})

/** The latest version applies; with none yet: default level names, no thresholds, outage → manual queue. */
export async function currentPolicy(db: DbLike): Promise<KycPolicyDto> {
  const [set] = await db.select().from(kycRuleSets).orderBy(desc(kycRuleSets.version)).limit(1)
  if (!set) return { id: null, version: 0, note: null, levels: DEFAULT_LEVELS, limits: DEFAULT_LIMITS, outage: 'manual', rules: [], createdAt: null, createdBy: null }
  const rules = await db.select().from(kycRules).where(eq(kycRules.ruleSetId, set.id)).orderBy(kycRules.priority, kycRules.key)
  return {
    id: set.id,
    version: set.version,
    note: set.note,
    levels: set.levels as KycLevelConfig[],
    limits: set.limits as unknown as KycLimits,
    outage: set.outage as OutageMode,
    rules: rules.map(ruleDto),
    createdAt: set.createdAt.toISOString(),
    createdBy: set.createdBy,
  }
}

export const engineRules = (p: Pick<KycPolicyDto, 'rules' | 'version'>): EngineRule[] => p.rules.map((r) => ({ ...r, ruleSetVersion: p.version }))

/** A new immutable version: custom rules as given, limits rules regenerated. Refuses a stale base version (409). */
export async function publishPolicy(
  db: DbLike,
  body: { baseVersion: number; note: string; levels: KycLevelConfig[]; limits: KycLimits; outage: OutageMode; rules: KycRuleSpec[] },
  actor: { actorUserId: string; ipHash: string | null },
) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bixyshop:kyc-policy'))`)
    const cur = await currentPolicy(tx)
    if (body.baseVersion !== cur.version) throw new AppError('CONFLICT', { details: { currentVersion: cur.version } })
    const [set] = await tx
      .insert(kycRuleSets)
      .values({ version: cur.version + 1, levels: body.levels, limits: body.limits as unknown as Record<string, unknown>, outage: body.outage, note: body.note, createdBy: actor.actorUserId })
      .returning()
    const all = [...body.rules.map((r) => ({ r, origin: 'custom' })), ...limitsRules(body.limits, body.levels).map((r) => ({ r, origin: 'limits' }))]
    if (all.length)
      await tx.insert(kycRules).values(
        all.map(({ r, origin }) => ({
          ruleSetId: set!.id,
          key: r.key,
          origin,
          name: r.name,
          enabled: r.enabled,
          priority: r.priority,
          scope: r.scope,
          effectiveFrom: r.effectiveFrom ? new Date(r.effectiveFrom) : null,
          effectiveTo: r.effectiveTo ? new Date(r.effectiveTo) : null,
          operator: r.operator,
          conditions: r.conditions,
          requiredLevel: r.requiredLevel,
          action: r.action,
          mandatory: r.mandatory,
          message: r.message,
        })),
      )
    const prevKeys = new Set(cur.rules.map((r) => r.key))
    const nextKeys = new Set(all.map((a) => a.r.key))
    await writeAudit(tx, {
      ...actor,
      action: 'kyc.policy.publish',
      targetType: 'kyc_rule_set',
      targetId: set!.id,
      metadata: {
        version: set!.version,
        previousVersion: cur.version,
        note: body.note,
        rules: all.length,
        added: [...nextKeys].filter((k) => !prevKeys.has(k)),
        removed: [...prevKeys].filter((k) => !nextKeys.has(k)),
        outage: body.outage,
        limits: body.limits,
      },
    })
    return currentPolicy(tx)
  })
}

// ---- customer facts and the gate --------------------------------------------------------------------------

export async function customerLevel(db: DbLike, userId: string): Promise<number> {
  const [p] = await db.select({ level: kycProfiles.level }).from(kycProfiles).where(eq(kycProfiles.userId, userId))
  return p?.level ?? 1
}

/** Committed spend, windows and account total (excluding one quote, so re-checking a committed quote never counts it twice). */
export async function spendHistory(db: DbLike, userId: string, now: Date, excludeQuoteId?: string) {
  const rows = await db
    .select({ amount: kycExposures.amountIrr, at: kycExposures.createdAt, quoteId: kycExposures.quoteId })
    .from(kycExposures)
    .where(and(eq(kycExposures.userId, userId), isNull(kycExposures.voidedAt)))
  const live = rows.filter((r) => r.quoteId !== excludeQuoteId)
  const spendIrr = {} as Record<KycWindow, string>
  const orders = {} as Record<KycWindow, number>
  for (const w of KYC_WINDOWS) {
    const from = now.getTime() - WINDOW_HOURS[w] * 3600_000
    const inWin = live.filter((r) => r.at.getTime() > from && r.at.getTime() <= now.getTime())
    spendIrr[w] = inWin.reduce((s, r) => s + r.amount, 0n).toString()
    orders[w] = inWin.length
  }
  return { previousAccountIrr: live.reduce((s, r) => s + r.amount, 0n).toString(), spendIrr, orders }
}

async function customerContext(db: DbLike, userId: string, now: Date, excludeQuoteId?: string) {
  const [user] = await db.select({ createdAt: users.createdAt }).from(users).where(eq(users.id, userId))
  if (!user) throw new AppError('NOT_FOUND')
  const [level, flags, exceptions, history] = [
    await customerLevel(db, userId),
    await db.select({ kind: riskFlags.kind }).from(riskFlags).where(and(eq(riskFlags.userId, userId), isNull(riskFlags.resolvedAt))),
    await db
      .select({ id: kycExceptions.id, ruleKey: kycExceptions.ruleKey })
      .from(kycExceptions)
      .where(and(eq(kycExceptions.userId, userId), isNull(kycExceptions.revokedAt), gt(kycExceptions.expiresAt, now))),
    await spendHistory(db, userId, now, excludeQuoteId),
  ]
  return {
    customer: { level, accountAgeHours: Math.max(0, (now.getTime() - user.createdAt.getTime()) / 3600_000), openFlags: [...new Set(flags.map((f) => f.kind as RiskFlagKind))] },
    exceptions,
    history,
  }
}

/**
 * The checkout gate on the exact quoted amounts (PRD §5.3 pseudocode). Persists the decision with matched rule
 * ids/versions, amounts and the context snapshot. With `commit` (the order workflow, inside its transaction)
 * a READY decision records the order's exposure, serialised per customer so parallel split orders are counted.
 * It never takes payment; refuse payment with assertPaymentAllowed().
 */
export async function evaluateCheckout(db: DbLike, userId: string, quote: Pick<QuoteDto, 'id' | 'lines' | 'totalIrr'>, opts: { commit?: boolean; now?: Date } = {}) {
  const now = opts.now ?? new Date()
  return db.transaction(async (tx) => {
    if (opts.commit) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'bixyshop:kyc-spend:' + userId}))`)
    const policy = await currentPolicy(tx)
    const ids = [...new Set(quote.lines.map((l) => l.packageId))]
    const rows = ids.length
      ? await tx
          .select({ id: packages.id, gameId: packages.gameId, always: packages.kycAlwaysRequired, min: packages.kycMinLevel, risk: packages.kycHighRisk, gameRisk: games.kycHighRisk })
          .from(packages)
          .innerJoin(games, eq(games.id, packages.gameId))
          .where(inArray(packages.id, ids))
      : []
    const lines: ContextLine[] = quote.lines.map((l) => {
      const p = rows.find((r) => r.id === l.packageId)
      return {
        packageId: l.packageId,
        gameId: p?.gameId ?? null,
        unitPriceIrr: l.unitPriceIrr,
        quantity: l.quantity,
        alwaysCheck: p?.always ?? false,
        highRisk: (p?.risk ?? false) || (p?.gameRisk ?? false),
        minLevel: p?.min ?? 0,
      }
    })
    const facts = await customerContext(tx, userId, now, quote.id)
    const ctx: KycContext = { now: now.toISOString(), lines, ...facts }
    const decision = evaluateKyc(engineRules(policy), ctx, policy.version)
    const [ev] = await tx
      .insert(kycEvaluations)
      .values({
        userId,
        quoteId: quote.id,
        ruleSetId: policy.id,
        ruleSetVersion: policy.version,
        outcome: decision.outcome,
        currentLevel: decision.currentLevel,
        requiredLevel: decision.requiredLevel,
        decision: decision as unknown as Record<string, unknown>,
        snapshot: ctx as unknown as Record<string, unknown>,
        createdAt: now,
      })
      .returning()
    if (opts.commit && decision.paymentAllowed)
      await tx.insert(kycExposures).values({ userId, quoteId: quote.id, evaluationId: ev!.id, amountIrr: BigInt(decision.amounts.cartTotalIrr), createdAt: now }).onConflictDoNothing()
    return { id: ev!.id, quoteId: quote.id, createdAt: ev!.createdAt.toISOString(), ...decision }
  })
}

/** For the order workflow (BIXY-05): an unpaid order that is cancelled or expires stops counting toward spend. */
export async function voidExposure(db: DbLike, quoteId: string, now = new Date()) {
  const rows = await db.update(kycExposures).set({ voidedAt: now }).where(and(eq(kycExposures.quoteId, quoteId), isNull(kycExposures.voidedAt))).returning({ id: kycExposures.id })
  return rows.length > 0
}

/** For the order workflow: payment may start only on READY_FOR_PAYMENT (fail closed). */
export function assertPaymentAllowed(d: KycDecision & { id: string }) {
  if (d.outcome === 'REVIEW_REQUIRED') throw new AppError('KYC_REVIEW_REQUIRED', { details: { evaluationId: d.id, requiredLevel: d.requiredLevel } })
  if (d.outcome !== 'READY_FOR_PAYMENT') throw new AppError('KYC_REQUIRED', { details: { evaluationId: d.id, requiredLevel: d.requiredLevel, currentLevel: d.currentLevel } })
}

// ---- decision SMS (D11: «نتیجه احراز», approve / changes / reject) -------------------------------------------

const DECISION_SMS: Record<string, string> = {
  approved: 'بیکسی‌شاپ: احراز هویت شما تأیید شد.',
  changes_requested: 'بیکسی‌شاپ: درخواست احراز شما نیاز به اصلاح دارد. جزئیات در حساب شما.',
  rejected: 'بیکسی‌شاپ: درخواست احراز شما رد شد. جزئیات و امکان اعتراض در حساب شما.',
}
/** In-app notification + SMS outbox row (sent after commit); no national code or reason text in the SMS. */
async function notifyDecision(db: DbLike, userId: string, status: string) {
  const body = DECISION_SMS[status]
  if (body) await db.insert(notifications).values({ userId, kind: 'kyc_result', body })
}

// ---- verification requests --------------------------------------------------------------------------------

const REASON_FA = new Map<string, string>(REVIEW_REASONS.map((r) => [r.value, r.label]))

export async function requestDto(db: DbLike, r: RequestRow): Promise<KycRequestDto> {
  const appealed = r.status === 'rejected' && !r.appealOf ? (await db.select({ id: kycRequests.id }).from(kycRequests).where(eq(kycRequests.appealOf, r.id))).length > 0 : true
  return {
    id: r.id,
    level: r.level,
    status: r.status as KycRequestStatus,
    source: r.source as KycRequestDto['source'],
    providerResult: (r.providerResult as ProviderResult | null) ?? null,
    nationalCodeMasked: r.nationalCodeLast4 ? `******${r.nationalCodeLast4}` : null,
    reasonId: r.reasonId,
    reasonFa: r.reasonId ? (REASON_FA.get(r.reasonId) ?? null) : null,
    message: r.message,
    appealOf: r.appealOf,
    appealable: r.status === 'rejected' && !r.appealOf && !appealed,
    createdAt: r.createdAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null,
  }
}

export async function raiseFlag(db: DbLike, userId: string, kind: RiskFlagKind, note: string, raisedBy: string | null) {
  // One open flag per kind is enough for the rules; repeated system events add no rows.
  const open = await db.select({ id: riskFlags.id }).from(riskFlags).where(and(eq(riskFlags.userId, userId), eq(riskFlags.kind, kind), isNull(riskFlags.resolvedAt)))
  if (open.length) return open[0]!.id
  const [f] = await db.insert(riskFlags).values({ userId, kind, note, raisedBy }).returning({ id: riskFlags.id })
  return f!.id
}

/**
 * One identity backs at most one verified account: true (and a duplicate_identity flag on the requester) when
 * another account already holds this national-code hash at level 2 or higher. Used on every path that can grant
 * L2 (provider match, manual submission, reviewer approval).
 */
async function isDuplicate(db: DbLike, r: Pick<RequestRow, 'userId' | 'nationalCodeHash'>) {
  if (!r.nationalCodeHash) return false
  const dup = await db
    .select({ userId: kycProfiles.userId })
    .from(kycProfiles)
    .where(and(eq(kycProfiles.nationalCodeHash, r.nationalCodeHash), ne(kycProfiles.userId, r.userId), sql`${kycProfiles.level} >= 2`))
    .limit(1)
  return dup.length > 0
}
export async function flagIfDuplicate(db: DbLike, r: Pick<RequestRow, 'userId' | 'nationalCodeHash'>) {
  const dup = await isDuplicate(db, r)
  if (dup) await raiseFlag(db, r.userId, 'duplicate_identity', 'کد ملی برای حساب دیگری تأیید شده است', null)
  return dup
}

/** Grants a level (never lowers it here) and records where it came from. */
async function grantLevel(db: DbLike, r: RequestRow, source: 'provider' | 'manual', by: string | null, now: Date) {
  const level = Math.max(await customerLevel(db, r.userId), r.level)
  const values = {
    level,
    source,
    providerRef: r.providerRef,
    nationalCodeHash: r.nationalCodeHash,
    nationalCodeLast4: r.nationalCodeLast4,
    verifiedAt: now,
    updatedBy: by,
    updatedAt: now,
  }
  // A manual L3 approval keeps the identity fields of the earlier L2 match.
  const keep = r.nationalCodeHash ? values : { level, source, verifiedAt: now, updatedBy: by, updatedAt: now }
  await db.insert(kycProfiles).values({ userId: r.userId, ...values }).onConflictDoUpdate({ target: kycProfiles.userId, set: keep })
}

/**
 * Provider outcome → request state (start route and signed callback). Never rejects and never approves on an
 * error: mismatch escalates to staff with a risk flag, an outage follows the policy's outage mode, a duplicate
 * identity goes to staff.
 */
export async function applyProviderOutcome(db: DbLike, r: RequestRow, outcome: { result: ProviderResult; providerRef: string | null }, outage: OutageMode, now = new Date()) {
  const set = (v: Partial<RequestRow>) => db.update(kycRequests).set({ ...v, updatedAt: now }).where(eq(kycRequests.id, r.id))
  const base = { providerResult: outcome.result, providerRef: outcome.providerRef ?? r.providerRef }
  let status: KycRequestStatus
  switch (outcome.result) {
    case 'match': {
      if (await flagIfDuplicate(db, r)) {
        status = 'manual_review'
        await set({ ...base, status, source: 'provider' })
        break
      }
      status = 'approved'
      await set({ ...base, status, source: 'provider', decidedAt: now })
      await notifyDecision(db, r.userId, status)
      await grantLevel(db, { ...r, ...base }, 'provider', null, now)
      await db.delete(kycIdentityVault).where(eq(kycIdentityVault.requestId, r.id))
      break
    }
    case 'mismatch':
      await raiseFlag(db, r.userId, 'identity_mismatch', 'سرویس احراز: کد ملی با شماره موبایل یکی نیست', null)
      status = 'manual_review'
      await set({ ...base, status, source: 'provider' })
      break
    case 'manual_review':
      status = 'manual_review'
      await set({ ...base, status, source: 'provider' })
      break
    case 'pending':
      status = 'provider_pending'
      await set({ ...base, status, source: 'provider' })
      break
    default:
      // unavailable / timeout: fail closed. «رفتن به صف بررسی دستی» or «منتظر ماندن» (closed; the customer retries).
      status = outage === 'manual' ? 'manual_review' : 'provider_unavailable'
      await set({ ...base, status, source: 'provider_error', ...(status === 'provider_unavailable' ? { decidedAt: now } : {}) })
      if (status === 'provider_unavailable') await db.delete(kycIdentityVault).where(eq(kycIdentityVault.requestId, r.id))
  }
  await writeAudit(db, {
    actorUserId: null,
    action: 'kyc.request.provider_result',
    targetType: 'kyc_request',
    targetId: r.id,
    metadata: { userId: r.userId, level: r.level, result: outcome.result, status },
  })
  return status
}

/** Reviewer decision (row-locked: a second decision on the same request gets 409). */
export async function decideRequest(
  db: DbLike,
  id: string,
  reviewer: { id: string; ipHash: string | null },
  decision: 'approve' | 'request_changes' | 'reject',
  body: { reasonId?: string; message?: string },
) {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(kycRequests).where(eq(kycRequests.id, id)).for('update')
    if (!r) throw new AppError('NOT_FOUND')
    // A provider_pending request can be taken over by staff (a callback that never comes must not strand the
    // customer); a late callback then finds it closed and is ignored.
    if (!OPEN_STATUSES.includes(r.status as KycRequestStatus)) throw new AppError('CONFLICT', { details: { status: r.status } })
    // Separation of duties: nobody decides their own verification.
    if (r.userId === reviewer.id) throw new AppError('SEPARATION_OF_DUTIES')
    // The same identity check as the provider path: a reviewer cannot approve a national code that already backs
    // another verified account (the flag is raised at submission, so the reviewer sees why).
    if (decision === 'approve' && (await isDuplicate(tx, r))) throw new AppError('CONFLICT', { details: { reason: 'DUPLICATE_IDENTITY' } })
    const now = new Date()
    const status: KycRequestStatus = decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'changes_requested'
    await tx
      .update(kycRequests)
      .set({ status, reasonId: body.reasonId ?? null, message: body.message ?? null, decidedBy: reviewer.id, decidedAt: now, updatedAt: now, ...(decision === 'approve' ? { source: 'manual' } : {}) })
      .where(eq(kycRequests.id, id))
    await tx.insert(kycReviewDecisions).values({ requestId: id, reviewerId: reviewer.id, decision, reasonId: body.reasonId ?? null, message: body.message ?? null })
    if (decision === 'approve') await grantLevel(tx, r, 'manual', reviewer.id, now)
    await notifyDecision(tx, r.userId, status)
    // Retention: the full national code is not kept after the decision.
    await tx.delete(kycIdentityVault).where(eq(kycIdentityVault.requestId, id))
    await writeAudit(tx, {
      actorUserId: reviewer.id,
      ipHash: reviewer.ipHash,
      action: `kyc.request.${decision}`,
      targetType: 'kyc_request',
      targetId: id,
      metadata: { userId: r.userId, level: r.level, reasonId: body.reasonId ?? null, previousStatus: r.status },
    })
    const [after] = await tx.select().from(kycRequests).where(eq(kycRequests.id, id))
    return after!
  })
}
