// BIXY-04 KYC and risk API (PRD §5, §11): customer status/start/appeal and the checkout gate, the signed
// provider callback, and the staff side (policy versions, simulator, verification queue and decisions, levels,
// risk flags, exceptions, product KYC flags). Server-side RBAC: `settings` changes policy and product flags,
// `verification` reviews and decides, `view` lists customers. Mock provider only; no payment is taken here.
import { createHmac } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import {
  KYC_CONSENT,
  OPEN_STATUSES,
  REVIEW_REASONS,
  appealBody,
  approveBody,
  callbackBody,
  canOnCustomer,
  decideBody,
  exceptionBody,
  gameKycBody,
  gateBody,
  kycStartBody,
  levelChangeBody,
  policyBody,
  resolveBody,
  riskFlagBody,
  kycSimulateBody,
  skuKycBody,
  type KycStatusDto,
  type Permission,
} from '@bixyshop/shared'
import {
  games,
  kycEvaluations,
  kycExceptions,
  kycExposures,
  kycIdentityVault,
  kycProfiles,
  kycProviderEvents,
  kycRequests,
  kycReviewDecisions,
  packages,
  riskFlags,
  userRoles,
  users,
  walletTransactions,
} from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { safeEqual } from '../../core/crypto'
import { enforceRateLimit } from '../../core/rate-limit'
import { requireAuth, requirePermission, requireStaff } from '../../core/auth-hooks'
import { adminPhone } from '../admin'
import { loadValidQuote } from '../pricing/quotes'
import { recheckHeldOrders } from '../orders/service'
import { evaluateKyc, limitsRules, type KycContext } from './engine'
import { callProvider, defaultProvider, type VerificationProvider } from './provider'
import {
  applyProviderOutcome,
  currentPolicy,
  customerLevel,
  decideRequest,
  engineRules,
  evaluateCheckout,
  flagIfDuplicate,
  nationalCodeHash,
  openNationalCode,
  publishPolicy,
  raiseFlag,
  requestDto,
  sealNationalCode,
  spendHistory,
  type RequestRow,
} from './service'

export interface KycPluginOptions {
  provider?: VerificationProvider
  /** Provider deadline; a slower answer counts as a timeout (outage rule). */
  timeoutMs?: number
}

const uuidParam = (v: unknown) => {
  const s = String(v ?? '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new AppError('NOT_FOUND')
  return s
}
const isUniqueViolation = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } }
  return x?.code === '23505' || x?.cause?.code === '23505'
}
const anyOf = (perms: Permission[]) => async (req: FastifyRequest) => {
  await requireStaff(req)
  if (!perms.some((p) => req.session!.user.permissions.includes(p))) throw new AppError('FORBIDDEN')
}
const MAX_EXCEPTION_DAYS = 30
const CALLBACK_SKEW_SECONDS = 300

/** Signature of a provider callback: hex HMAC-SHA256 of `${timestamp}.${rawBody}`. */
export const callbackSignature = (key: Buffer, timestamp: string, raw: string) => createHmac('sha256', key).update(`${timestamp}.${raw}`).digest('hex')

export async function kycRoutes(app: FastifyInstance, opts: KycPluginOptions): Promise<void> {
  const provider = opts.provider ?? defaultProvider(app.config)
  const timeoutMs = opts.timeoutMs ?? 8000
  const auth = { preHandler: requireAuth }
  const actor = (req: FastifyRequest) => ({ actorUserId: req.session!.user.id, ipHash: req.ipHash })

  // ---- customer --------------------------------------------------------------------------------------------

  app.get('/api/kyc/status', auth, async (req): Promise<KycStatusDto> => {
    const me = req.session!.user.id
    const [policy, level, [last], history] = [
      await currentPolicy(app.db),
      await customerLevel(app.db, me),
      await app.db.select().from(kycRequests).where(eq(kycRequests.userId, me)).orderBy(desc(kycRequests.createdAt)).limit(1),
      await spendHistory(app.db, me, new Date()),
    ]
    const open = !!last && OPEN_STATUSES.includes(last.status as never)
    const cap = (c: { on: boolean; caps: Record<string, string | null> }) => (c.on ? (c.caps[String(Math.min(Math.max(level, 1), 3))] ?? null) : null)
    return {
      level,
      levels: policy.levels,
      request: last ? await requestDto(app.db, last) : null,
      canRequest: open ? [] : level < 2 ? [2] : level === 2 ? [3] : [],
      caps: { cartIrr: cap(policy.limits.cartCap), accountIrr: cap(policy.limits.accountCap), accountUsedIrr: history.previousAccountIrr },
      consent: KYC_CONSENT,
      mock: provider.name === 'mock',
    }
  })

  app.post('/api/kyc/start', auth, async (req, reply) => {
    const s = req.session!
    await enforceRateLimit(app.db, `kyc:start:user:${s.user.id}`, { limit: 5, windowSeconds: 3600 })
    if (req.ipHash) await enforceRateLimit(app.db, `kyc:start:ip:${req.ipHash}`, { limit: 20, windowSeconds: 3600 })
    const b = kycStartBody.parse(req.body)
    if (b.consentVersion !== KYC_CONSENT.version) throw new AppError('VALIDATION_FAILED', { details: [{ path: 'consentVersion', code: 'stale', message: 'consent text changed' }] })
    const policy = await currentPolicy(app.db)
    const level = await customerLevel(app.db, s.user.id)
    if (b.level <= level || (b.level === 3 && level < 2)) throw new AppError('KYC_LEVEL_NOT_ALLOWED', { details: { currentLevel: level } })
    let evaluationId: string | null = null
    if (b.evaluationId) {
      const [ev] = await app.db.select({ id: kycEvaluations.id }).from(kycEvaluations).where(and(eq(kycEvaluations.id, b.evaluationId), eq(kycEvaluations.userId, s.user.id)))
      evaluationId = ev?.id ?? null
    }
    // After a staff rejection the next request goes to staff too: a fresh code must not bypass the rejection and
    // its one appeal on the automatic path.
    const [rejected] = await app.db.select({ id: kycRequests.id }).from(kycRequests).where(and(eq(kycRequests.userId, s.user.id), eq(kycRequests.status, 'rejected'))).limit(1)
    const auto = b.level === 2 && policy.levels[1]!.method === 'auto' && !rejected
    const now = new Date()
    let row: RequestRow
    try {
      row = await app.db.transaction(async (tx) => {
        const [r] = await tx
          .insert(kycRequests)
          .values({
            userId: s.user.id,
            level: b.level,
            status: auto ? 'provider_pending' : 'manual_review',
            source: auto ? 'provider' : 'manual',
            provider: auto ? provider.name : null,
            nationalCodeHash: b.level === 2 ? nationalCodeHash(app.config, b.nationalCode) : null,
            nationalCodeLast4: b.level === 2 ? b.nationalCode.slice(-4) : null,
            consentVersion: b.consentVersion,
            consentAt: now,
            evaluationId,
            note: b.level === 3 ? (b.note ?? null) : null,
            createdAt: now,
            updatedAt: now,
          })
          .returning()
        if (b.level === 2) await tx.insert(kycIdentityVault).values({ requestId: r!.id, nationalCodeEnc: sealNationalCode(app.config, r!.id, b.nationalCode) })
        if (!auto) await flagIfDuplicate(tx, r!)
        await writeAudit(tx, { ...actor(req), action: 'kyc.request.start', targetType: 'kyc_request', targetId: r!.id, metadata: { level: b.level, method: auto ? 'auto' : 'manual', consentVersion: b.consentVersion } })
        return r!
      })
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError('KYC_REQUEST_OPEN')
      throw e
    }
    if (auto && b.level === 2) {
      // Outside the transaction: a slow provider never holds row locks. Mock mode: nothing leaves the process.
      const outcome = await callProvider(provider, { requestId: row.id, nationalCode: b.nationalCode, mobileE164: s.user.phoneE164 }, timeoutMs)
      await app.db.transaction(async (tx) => {
        const [r] = await tx.select().from(kycRequests).where(eq(kycRequests.id, row.id)).for('update')
        if (r?.status === 'provider_pending') await applyProviderOutcome(tx, r, outcome, policy.outage)
      })
    }
    const [after] = await app.db.select().from(kycRequests).where(eq(kycRequests.id, row.id))
    if (after!.status === 'approved') await recheckHeldOrders(app.db, app.config, s.user.id)
    return reply.status(201).send({ request: await requestDto(app.db, after!) })
  })

  /** One appeal per rejected request: a new request that goes to the staff queue. */
  app.post<{ Params: { id: string } }>('/api/kyc/requests/:id/appeal', auth, async (req, reply) => {
    const me = req.session!.user.id
    await enforceRateLimit(app.db, `kyc:appeal:user:${me}`, { limit: 5, windowSeconds: 3600 })
    const b = appealBody.parse(req.body)
    const [r] = await app.db.select().from(kycRequests).where(eq(kycRequests.id, uuidParam(req.params.id)))
    if (!r || r.userId !== me) throw new AppError('NOT_FOUND')
    if (r.status !== 'rejected' || r.appealOf) throw new AppError('CONFLICT', { details: { status: r.status } })
    // The full code was deleted at the rejection; an L2 appeal re-sends it so the reviewer can check it again.
    if (r.level === 2 && !b.nationalCode) throw new AppError('VALIDATION_FAILED', { details: [{ path: 'nationalCode', code: 'required', message: 'required for a level 2 appeal' }] })
    const code = r.level === 2 ? b.nationalCode! : null
    const now = new Date()
    try {
      const appeal = await app.db.transaction(async (tx) => {
        const [a] = await tx
          .insert(kycRequests)
          .values({
            userId: me,
            level: r.level,
            status: 'manual_review',
            source: 'manual',
            nationalCodeHash: code ? nationalCodeHash(app.config, code) : null,
            nationalCodeLast4: code ? code.slice(-4) : null,
            consentVersion: r.consentVersion,
            consentAt: r.consentAt,
            evaluationId: r.evaluationId,
            note: b.message,
            appealOf: r.id,
            createdAt: now,
            updatedAt: now,
          })
          .returning()
        if (code) {
          await tx.insert(kycIdentityVault).values({ requestId: a!.id, nationalCodeEnc: sealNationalCode(app.config, a!.id, code) })
          await flagIfDuplicate(tx, a!)
        }
        await writeAudit(tx, { ...actor(req), action: 'kyc.request.appeal', targetType: 'kyc_request', targetId: a!.id, metadata: { appealOf: r.id, level: r.level } })
        return a!
      })
      return reply.status(201).send({ request: await requestDto(app.db, appeal) })
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError('CONFLICT')
      throw e
    }
  })

  /** Checkout gate on a valid quote (no payment here): READY_FOR_PAYMENT, KYC_REQUIRED or REVIEW_REQUIRED. */
  app.post('/api/kyc/gate', auth, async (req) => {
    const me = req.session!.user.id
    await enforceRateLimit(app.db, `kyc:gate:user:${me}`, { limit: 30, windowSeconds: 60 })
    const { quoteId } = gateBody.parse(req.body)
    const quote = await loadValidQuote(app.db, app.config, quoteId, me)
    return { evaluation: await evaluateCheckout(app.db, me, quote), quote }
  })

  // ---- provider callback (no session; authenticity by signature, replay by event id + timestamp) ----------

  await app.register(async (cb) => {
    cb.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body))
    cb.post('/api/kyc/provider-callback', async (req) => {
      const raw = typeof req.body === 'string' ? req.body : ''
      const ts = String(req.headers['x-kyc-timestamp'] ?? '')
      const sig = String(req.headers['x-kyc-signature'] ?? '')
      const skew = Math.abs(Date.now() / 1000 - Number(ts))
      if (!/^\d{10}$/.test(ts) || !(skew <= CALLBACK_SKEW_SECONDS) || !safeEqual(sig, callbackSignature(provider.callbackKey(app.config), ts, raw))) {
        req.log.warn({ provider: provider.name }, 'kyc callback refused: bad signature or timestamp')
        throw new AppError('CALLBACK_INVALID')
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(raw)
      } catch {
        throw new AppError('VALIDATION_FAILED')
      }
      const b = callbackBody.parse(parsed)
      const policy = await currentPolicy(app.db)
      return app.db.transaction(async (tx) => {
        const [r] = await tx.select().from(kycRequests).where(eq(kycRequests.providerRef, b.providerRef)).for('update')
        const fresh = await tx.insert(kycProviderEvents).values({ eventId: b.eventId, provider: provider.name, requestId: r?.id ?? null }).onConflictDoNothing().returning()
        if (!fresh.length) return { ok: true, duplicate: true }
        if (!r || r.status !== 'provider_pending') return { ok: true, ignored: true }
        return { ok: true, status: await applyProviderOutcome(tx, r, { result: b.result, providerRef: b.providerRef }, policy.outage), userId: r.userId }
      }).then(async (res) => {
        if ('userId' in res && res.status === 'approved') await recheckHeldOrders(app.db, app.config, res.userId!)
        const { userId: _u, ...out } = res as typeof res & { userId?: string }
        return out
      })
    })
  })

  // ---- staff: policy and simulator ---------------------------------------------------------------------------

  app.get('/api/admin/kyc/policy', { preHandler: anyOf(['settings', 'verification']) }, async () => ({ policy: await currentPolicy(app.db) }))

  app.post('/api/admin/kyc/policies', { preHandler: requirePermission('settings') }, async (req, reply) => {
    const b = policyBody.parse(req.body)
    return reply.status(201).send({ policy: await publishPolicy(app.db, b, actor(req)) })
  })

  /** PRD §18.3 simulator: a sample cart and customer against the current or the given rules; nothing is stored. */
  app.post('/api/admin/kyc/policies/test', { preHandler: anyOf(['settings', 'verification']) }, async (req) => {
    const b = kycSimulateBody.parse(req.body)
    const policy = await currentPolicy(app.db)
    const levels = b.levels ?? policy.levels
    const custom = b.rules ? b.rules.map((r) => ({ ...r, id: null, ruleSetVersion: null })) : engineRules({ ...policy, rules: policy.rules.filter((r) => r.origin === 'custom') })
    const lim = (b.limits ? limitsRules(b.limits, levels) : []).map((r) => ({ ...r, id: null, ruleSetVersion: null }))
    const fromPolicy = b.limits ? [] : engineRules({ ...policy, rules: policy.rules.filter((r) => r.origin === 'limits') })
    const now = b.at ? new Date(b.at) : new Date()
    const zero = { '24h': '0', '7d': '0', '30d': '0' }
    const ctx: KycContext = {
      now: now.toISOString(),
      customer: { level: b.customer.level, accountAgeHours: b.customer.accountAgeDays * 24, openFlags: b.customer.openFlags },
      lines: b.lines.map((l) => ({ packageId: l.packageId ?? null, gameId: l.gameId ?? null, unitPriceIrr: l.unitPriceIrr, quantity: l.quantity, alwaysCheck: l.alwaysCheck, highRisk: l.highRisk, minLevel: l.minLevel })),
      history: {
        previousAccountIrr: b.customer.previousAccountIrr,
        spendIrr: { ...zero, ...b.customer.spendIrr },
        orders: { '24h': 0, '7d': 0, '30d': 0, ...b.customer.orders },
      },
      exceptions: [],
    }
    return { decision: evaluateKyc([...custom, ...lim, ...fromPolicy], ctx, policy.version), simulated: true, inline: !!b.rules || !!b.limits }
  })

  // ---- staff: verification queue and decisions -----------------------------------------------------------------

  const verification = { preHandler: requirePermission('verification') }

  async function names(ids: (string | null)[]) {
    const list = [...new Set(ids.filter((x): x is string => !!x))]
    const rows = list.length ? await app.db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, list)) : []
    return new Map(rows.map((r) => [r.id, r.name]))
  }

  async function queueItems(rows: RequestRow[], perms: readonly Permission[]) {
    const people = rows.length ? await app.db.select().from(users).where(inArray(users.id, [...new Set(rows.map((r) => r.userId))])) : []
    const evIds = rows.map((r) => r.evaluationId).filter((x): x is string => !!x)
    const evs = evIds.length ? await app.db.select().from(kycEvaluations).where(inArray(kycEvaluations.id, evIds)) : []
    const reviewers = await names(rows.map((r) => r.decidedBy))
    return Promise.all(
      rows.map(async (r) => {
        const u = people.find((p) => p.id === r.userId)!
        const ev = evs.find((e) => e.id === r.evaluationId)
        const d = ev?.decision as { messageFa?: string | null; amounts?: { cartTotalIrr: string } } | undefined
        return {
          ...(await requestDto(app.db, r)),
          userId: r.userId,
          name: u.displayName,
          phone: adminPhone(u.phoneE164, perms),
          decidedByName: r.decidedBy ? (reviewers.get(r.decidedBy) ?? null) : null,
          note: r.note,
          trigger: ev ? { evaluationId: ev.id, messageFa: d?.messageFa ?? null, cartTotalIrr: d?.amounts?.cartTotalIrr ?? null, requiredLevel: ev.requiredLevel } : null,
        }
      }),
    )
  }

  app.get('/api/admin/verifications/reasons', verification, async () => ({ reasons: REVIEW_REASONS }))

  app.get<{ Querystring: { tab?: string } }>('/api/admin/verifications', verification, async (req) => {
    const tab = req.query.tab ?? 'open'
    const statuses = tab === 'changes' ? ['changes_requested'] : tab === 'done' ? ['approved', 'rejected', 'provider_unavailable'] : ['manual_review', 'provider_pending']
    // ponytail: first 100 per tab; add paging when the queue is that long.
    const rows = await app.db
      .select()
      .from(kycRequests)
      .where(inArray(kycRequests.status, statuses))
      .orderBy(tab === 'done' ? desc(kycRequests.updatedAt) : asc(kycRequests.createdAt))
      .limit(100)
    const counts = await app.db.select({ status: kycRequests.status, n: sql<number>`count(*)::int` }).from(kycRequests).groupBy(kycRequests.status)
    const n = (s: string[]) => counts.filter((c) => s.includes(c.status)).reduce((a, c) => a + c.n, 0)
    return { items: await queueItems(rows, req.session!.user.permissions), counts: { open: n(['manual_review', 'provider_pending']), changes: n(['changes_requested']) } }
  })

  /** Detail; the full national code only while the request is open (audited view). */
  app.get<{ Params: { id: string } }>('/api/admin/verifications/:id', verification, async (req) => {
    const [r] = await app.db.select().from(kycRequests).where(eq(kycRequests.id, uuidParam(req.params.id)))
    if (!r) throw new AppError('NOT_FOUND')
    const [item] = await queueItems([r], req.session!.user.permissions)
    const [vault] = await app.db.select().from(kycIdentityVault).where(eq(kycIdentityVault.requestId, r.id))
    let nationalCode: string | null = null
    if (vault) {
      nationalCode = openNationalCode(app.config, r.id, vault.nationalCodeEnc)
      await writeAudit(app.db, { ...actor(req), action: 'kyc.identity.view', targetType: 'kyc_request', targetId: r.id, metadata: { userId: r.userId } })
    }
    const decisions = await app.db.select().from(kycReviewDecisions).where(eq(kycReviewDecisions.requestId, r.id)).orderBy(asc(kycReviewDecisions.createdAt))
    const who = await names(decisions.map((d) => d.reviewerId))
    const flags = await app.db.select().from(riskFlags).where(and(eq(riskFlags.userId, r.userId), isNull(riskFlags.resolvedAt)))
    const history = await spendHistory(app.db, r.userId, new Date())
    return {
      request: {
        ...item,
        nationalCode,
        currentLevel: await customerLevel(app.db, r.userId),
        accountTotalIrr: history.previousAccountIrr,
        decisions: decisions.map((d) => ({ decision: d.decision, reasonId: d.reasonId, message: d.message, reviewerName: who.get(d.reviewerId) ?? null, createdAt: d.createdAt.toISOString() })),
        openFlags: flags.map((f) => ({ id: f.id, kind: f.kind, note: f.note, createdAt: f.createdAt.toISOString() })),
      },
    }
  })

  for (const [path, decision] of [
    ['approve', 'approve'],
    ['request-changes', 'request_changes'],
    ['reject', 'reject'],
  ] as const) {
    app.post<{ Params: { id: string } }>(`/api/admin/verifications/:id/${path}`, verification, async (req) => {
      const b = decision === 'approve' ? approveBody.parse(req.body ?? {}) : decideBody.parse(req.body)
      const r = await decideRequest(app.db, uuidParam(req.params.id), { id: req.session!.user.id, ipHash: req.ipHash }, decision, b)
      // BIXY-05: orders held on KYC re-run the gate once the level changed.
      if (decision === 'approve') await recheckHeldOrders(app.db, app.config, r.userId)
      return { request: await requestDto(app.db, r) }
    })
  }

  // ---- staff: customer level, risk flags, exceptions ---------------------------------------------------------

  const notSelf = (req: FastifyRequest, userId: string) => {
    if (userId === req.session!.user.id) throw new AppError('SEPARATION_OF_DUTIES')
  }

  app.get<{ Params: { id: string } }>('/api/admin/customers/:id/kyc', verification, async (req) => {
    const id = uuidParam(req.params.id)
    const now = new Date()
    const [profile] = await app.db.select().from(kycProfiles).where(eq(kycProfiles.userId, id))
    const [flags, exceptions, evaluations, history] = [
      await app.db.select().from(riskFlags).where(eq(riskFlags.userId, id)).orderBy(desc(riskFlags.createdAt)).limit(50),
      await app.db.select().from(kycExceptions).where(eq(kycExceptions.userId, id)).orderBy(desc(kycExceptions.createdAt)).limit(50),
      await app.db.select().from(kycEvaluations).where(eq(kycEvaluations.userId, id)).orderBy(desc(kycEvaluations.createdAt)).limit(20),
      await spendHistory(app.db, id, now),
    ]
    return {
      level: profile?.level ?? 1,
      source: profile?.source ?? 'otp',
      verifiedAt: profile?.verifiedAt?.toISOString() ?? null,
      nationalCodeMasked: profile?.nationalCodeLast4 ? `******${profile.nationalCodeLast4}` : null,
      history,
      flags: flags.map((f) => ({ id: f.id, kind: f.kind, note: f.note, open: !f.resolvedAt, createdAt: f.createdAt.toISOString() })),
      exceptions: exceptions.map((e) => ({ id: e.id, ruleKey: e.ruleKey, reason: e.reason, expiresAt: e.expiresAt.toISOString(), active: !e.revokedAt && e.expiresAt > now })),
      evaluations: evaluations.map((e) => ({ id: e.id, quoteId: e.quoteId, outcome: e.outcome, requiredLevel: e.requiredLevel, ruleSetVersion: e.ruleSetVersion, createdAt: e.createdAt.toISOString() })),
    }
  })

  app.post<{ Params: { id: string } }>('/api/admin/customers/:id/level', verification, async (req) => {
    const id = uuidParam(req.params.id)
    notSelf(req, id)
    const b = levelChangeBody.parse(req.body)
    const [u] = await app.db.select({ id: users.id }).from(users).where(eq(users.id, id))
    if (!u) throw new AppError('NOT_FOUND')
    const from = await customerLevel(app.db, id)
    const now = new Date()
    await app.db.transaction(async (tx) => {
      await tx
        .insert(kycProfiles)
        .values({ userId: id, level: b.level, source: 'manual', verifiedAt: now, updatedBy: req.session!.user.id, updatedAt: now })
        .onConflictDoUpdate({ target: kycProfiles.userId, set: { level: b.level, source: 'manual', verifiedAt: now, updatedBy: req.session!.user.id, updatedAt: now } })
      await writeAudit(tx, { ...actor(req), action: 'kyc.level.change', targetType: 'user', targetId: id, metadata: { from, to: b.level, reason: b.reason } })
    })
    await recheckHeldOrders(app.db, app.config, id)
    return { level: b.level }
  })

  app.post('/api/admin/kyc/risk-flags', verification, async (req, reply) => {
    const b = riskFlagBody.parse(req.body)
    const [u] = await app.db.select({ id: users.id }).from(users).where(eq(users.id, b.userId))
    if (!u) throw new AppError('NOT_FOUND')
    const id = await app.db.transaction(async (tx) => {
      const fid = await raiseFlag(tx, b.userId, b.kind, b.note, req.session!.user.id)
      await writeAudit(tx, { ...actor(req), action: 'kyc.flag.raise', targetType: 'risk_flag', targetId: fid, metadata: { userId: b.userId, kind: b.kind } })
      return fid
    })
    return reply.status(201).send({ id })
  })

  app.post<{ Params: { id: string } }>('/api/admin/kyc/risk-flags/:id/resolve', verification, async (req) => {
    const b = resolveBody.parse(req.body)
    return app.db.transaction(async (tx) => {
      const [f] = await tx.select().from(riskFlags).where(eq(riskFlags.id, uuidParam(req.params.id))).for('update')
      if (!f) throw new AppError('NOT_FOUND')
      if (f.resolvedAt) throw new AppError('CONFLICT')
      notSelf(req, f.userId)
      await tx.update(riskFlags).set({ resolvedAt: new Date(), resolvedBy: req.session!.user.id, resolutionNote: b.note }).where(eq(riskFlags.id, f.id))
      await writeAudit(tx, { ...actor(req), action: 'kyc.flag.resolve', targetType: 'risk_flag', targetId: f.id, metadata: { userId: f.userId, kind: f.kind, note: b.note } })
      return { ok: true }
    })
  })

  app.post('/api/admin/kyc/exceptions', verification, async (req, reply) => {
    const b = exceptionBody.parse(req.body)
    notSelf(req, b.userId)
    const expiresAt = new Date(b.expiresAt)
    const now = Date.now()
    if (expiresAt.getTime() <= now || expiresAt.getTime() > now + MAX_EXCEPTION_DAYS * 86_400_000)
      throw new AppError('VALIDATION_FAILED', { details: [{ path: 'expiresAt', code: 'range', message: `within ${MAX_EXCEPTION_DAYS} days` }] })
    // A broad exemption waives every non-mandatory rule (caps, review holds): super admin only (DECISIONS).
    if (!b.ruleKey && !req.session!.user.roles.includes('super_admin')) throw new AppError('FORBIDDEN', { details: { reason: 'BROAD_EXCEPTION_SUPER_ADMIN' } })
    if (b.ruleKey) {
      const rule = (await currentPolicy(app.db)).rules.find((r) => r.key === b.ruleKey)
      if (!rule) throw new AppError('VALIDATION_FAILED', { details: [{ path: 'ruleKey', code: 'unknown', message: 'no such rule' }] })
      // Mandatory checks are never waived; the appeal/manual-review route applies instead.
      if (rule.mandatory) throw new AppError('FORBIDDEN', { details: { reason: 'MANDATORY_RULE' } })
    }
    const [u] = await app.db.select({ id: users.id }).from(users).where(eq(users.id, b.userId))
    if (!u) throw new AppError('NOT_FOUND')
    const e = await app.db.transaction(async (tx) => {
      const [row] = await tx.insert(kycExceptions).values({ userId: b.userId, ruleKey: b.ruleKey, reason: b.reason, grantedBy: req.session!.user.id, expiresAt }).returning()
      await writeAudit(tx, { ...actor(req), action: 'kyc.exception.grant', targetType: 'kyc_exception', targetId: row!.id, metadata: { userId: b.userId, ruleKey: b.ruleKey, reason: b.reason, expiresAt: b.expiresAt } })
      return row!
    })
    await recheckHeldOrders(app.db, app.config, b.userId)
    return reply.status(201).send({ id: e.id })
  })

  app.post<{ Params: { id: string } }>('/api/admin/kyc/exceptions/:id/revoke', verification, async (req) => {
    const b = resolveBody.parse(req.body)
    return app.db.transaction(async (tx) => {
      const [e] = await tx.select().from(kycExceptions).where(eq(kycExceptions.id, uuidParam(req.params.id))).for('update')
      if (!e) throw new AppError('NOT_FOUND')
      if (e.revokedAt) throw new AppError('CONFLICT')
      await tx.update(kycExceptions).set({ revokedAt: new Date(), revokedBy: req.session!.user.id }).where(eq(kycExceptions.id, e.id))
      await writeAudit(tx, { ...actor(req), action: 'kyc.exception.revoke', targetType: 'kyc_exception', targetId: e.id, metadata: { userId: e.userId, note: b.note } })
      return { ok: true }
    })
  })

  // ---- staff: product KYC flags (policy setting) ----------------------------------------------------------------

  app.patch<{ Params: { id: string } }>('/api/admin/kyc/packages/:id', { preHandler: requirePermission('settings') }, async (req) => {
    const b = skuKycBody.parse(req.body)
    const set = { ...(b.alwaysCheck !== undefined && { kycAlwaysRequired: b.alwaysCheck }), ...(b.minLevel !== undefined && { kycMinLevel: b.minLevel }), ...(b.highRisk !== undefined && { kycHighRisk: b.highRisk }) }
    return app.db.transaction(async (tx) => {
      const [p] = await tx.update(packages).set(set).where(eq(packages.id, uuidParam(req.params.id))).returning()
      if (!p) throw new AppError('NOT_FOUND')
      await writeAudit(tx, { ...actor(req), action: 'kyc.package.flags', targetType: 'package', targetId: p.id, metadata: b })
      return { packageId: p.id, alwaysCheck: p.kycAlwaysRequired, minLevel: p.kycMinLevel, highRisk: p.kycHighRisk }
    })
  })

  app.patch<{ Params: { id: string } }>('/api/admin/kyc/games/:id', { preHandler: requirePermission('settings') }, async (req) => {
    const b = gameKycBody.parse(req.body)
    return app.db.transaction(async (tx) => {
      const [g] = await tx.update(games).set({ kycHighRisk: b.highRisk }).where(eq(games.id, uuidParam(req.params.id))).returning()
      if (!g) throw new AppError('NOT_FOUND')
      await writeAudit(tx, { ...actor(req), action: 'kyc.game.flags', targetType: 'game', targetId: g.id, metadata: b })
      return { gameId: g.id, highRisk: g.kycHighRisk }
    })
  })

  // ---- staff: customers list (S-10, canOnCustomer 'view') ------------------------------------------------------

  app.get('/api/admin/customers', { preHandler: requirePermission('view') }, async (req) => {
    const perms = req.session!.user.permissions
    // ponytail: newest 200 customers; add search + paging with the customers screen's server filters.
    const rows = await app.db
      .select()
      .from(users)
      .where(sql`not exists (select 1 from ${userRoles} where ${userRoles.userId} = ${users.id} and ${userRoles.role} <> 'customer')`)
      .orderBy(desc(users.createdAt))
      .limit(200)
    const ids = rows.map((u) => u.id)
    const [profiles, totals] = ids.length
      ? [
          await app.db.select({ userId: kycProfiles.userId, level: kycProfiles.level }).from(kycProfiles).where(inArray(kycProfiles.userId, ids)),
          await app.db
            .select({ userId: kycExposures.userId, total: sql<string>`sum(${kycExposures.amountIrr})::text` })
            .from(kycExposures)
            .where(and(inArray(kycExposures.userId, ids), isNull(kycExposures.voidedAt)))
            .groupBy(kycExposures.userId),
        ]
      : [[], []]
    // QA-10: the balance (sum of posted wallet transactions) only for those who act on wallets; null = not allowed.
    const seesWallet = canOnCustomer(perms, 'wallet')
    const wallets =
      seesWallet && ids.length
        ? await app.db
            .select({ userId: walletTransactions.userId, balance: sql<string>`sum(${walletTransactions.amountIrr})::text` })
            .from(walletTransactions)
            .where(and(inArray(walletTransactions.userId, ids), eq(walletTransactions.status, 'done')))
            .groupBy(walletTransactions.userId)
        : []
    const policy = await currentPolicy(app.db)
    return {
      levels: policy.levels,
      customers: rows.map((u) => ({
          id: u.id,
          phone: adminPhone(u.phoneE164, perms),
          displayName: u.displayName,
          status: u.status,
          createdAt: u.createdAt.toISOString(),
          kycLevel: profiles.find((p) => p.userId === u.id)?.level ?? 1,
          accountTotalIrr: totals.find((t) => t.userId === u.id)?.total ?? '0',
          walletBalanceIrr: seesWallet ? (wallets.find((t) => t.userId === u.id)?.balance ?? '0') : null,
        })),
    }
  })
}
