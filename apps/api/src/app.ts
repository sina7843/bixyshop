import { randomUUID } from 'node:crypto'
import Fastify, { type FastifyInstance } from 'fastify'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import type { Config } from './config'
import { createDb, type Db } from './db/client'
import { hashIp } from './core/crypto'
import { csrfGuard } from './core/csrf'
import { registerErrorHandling } from './core/errors'
import { LOG_REDACT_PATHS, logCensor, loggableError, logReq } from './core/redact'
import { SESSION_COOKIE } from './core/cookies'
import { loadSession, type SessionContext } from './core/sessions'
import { MockSmsProvider, type SmsProvider } from './core/sms'
import { healthRoutes } from './routes/health'
import { authRoutes } from './modules/auth'
import { accountRoutes } from './modules/account'
import { staffRoutes } from './modules/staff'
import { adminRoutes } from './modules/admin'
import { catalogRoutes } from './modules/catalog'
import { pricingRoutes } from './modules/pricing'
import { kycRoutes, type KycPluginOptions } from './modules/kyc'
import { orderRoutes } from './modules/orders'
import { flushNotifications } from './modules/orders/service'
import { paymentRoutes } from './modules/payments'
import { defaultPaymentProvider, type PaymentProvider } from './modules/payments/provider'
import { fulfillmentRoutes } from './modules/fulfillment'
import { supportRoutes } from './modules/support'
import { opsRoutes } from './modules/ops'

declare module 'fastify' {
  interface FastifyInstance {
    config: Config
    db: Db
    sms: SmsProvider
    /** On the root instance (QA-01): the reconciliation sweep of server.ts reads it, not only the payment routes. */
    payments: PaymentProvider
  }
  interface FastifyRequest {
    /** Live session or null (set by the global session loader). */
    session: SessionContext | null
    /** Keyed hash of the client IP; full IPs are never stored. */
    readonly ipHash: string | null
  }
}

export interface BuildAppOptions {
  /** Inject a database (tests); otherwise one is created from DATABASE_URL and closed with the app. */
  db?: Db
  sms?: SmsProvider
  /** Tests: a scripted verification provider and its deadline. */
  kyc?: KycPluginOptions
  /** Tests: the payment provider (default: the deterministic mock outside production). */
  payments?: PaymentProvider
  /** Tests: capture the JSON log lines (level info) instead of the silent test logger. */
  logStream?: { write(line: string): void }
}

/** Builds the API without listening (use `app.inject` in tests). Feature modules register routes on the result. */
export async function buildApp(config: Config, opts: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: opts.logStream ? 'info' : config.NODE_ENV === 'test' ? 'silent' : config.LOG_LEVEL,
      redact: { paths: LOG_REDACT_PATHS, censor: logCensor },
      // err: query errors keep only name + codes (U-01); the typing wants message/stack, which they drop on purpose.
      serializers: { req: logReq, err: (e: Error) => loggableError(e) as never },
      ...(opts.logStream ? { stream: opts.logStream } : {}),
    },
    genReqId: () => randomUUID(),
    requestIdHeader: false, // never trust a client-supplied id
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 64 * 1024,
  })

  let db = opts.db
  if (!db) {
    const created = createDb(config.DATABASE_URL)
    db = created.db
    app.addHook('onClose', async () => created.pool.end())
  }
  app.decorate('config', config)
  app.decorate('db', db)
  app.decorate('sms', opts.sms ?? new MockSmsProvider(db))
  app.decorate('payments', opts.payments ?? defaultPaymentProvider(config))
  app.decorateRequest('session', null)
  app.decorateRequest('ipHash', {
    getter(this: { ip: string; server: FastifyInstance }) {
      return hashIp(this.server.config.SESSION_SECRET, this.ip)
    },
  })

  registerErrorHandling(app)
  await app.register(helmet, { contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } })
  await app.register(cookie)

  app.addHook('onRequest', async (req, reply) => {
    reply.header('x-request-id', req.id)
    reply.header('cache-control', 'no-store')
    req.session = await loadSession(app.db, req.cookies[SESSION_COOKIE])
  })
  app.addHook('onRequest', csrfGuard)

  app.addHook('onReady', async () => {
    try {
      await app.sms.reportHealth()
    } catch (err) {
      app.log.warn({ err: loggableError(err) }, 'could not record provider health')
    }
  })

  await app.register(healthRoutes)
  // Feature modules (src/modules/*) register their route plugins here.
  await app.register(authRoutes)
  await app.register(accountRoutes)
  await app.register(staffRoutes)
  await app.register(adminRoutes)
  await app.register(catalogRoutes)
  await app.register(pricingRoutes)
  await app.register(kycRoutes, opts.kyc ?? {})
  await app.register(orderRoutes)
  await app.register(paymentRoutes)
  await app.register(fulfillmentRoutes)
  await app.register(supportRoutes)
  await app.register(opsRoutes)
  // BIXY-05: notifications are written in the business transaction; their SMS goes out right after the response.
  app.addHook('onResponse', async (req) => {
    if (req.method !== 'GET') await flushNotifications(app.db, app.sms).catch((err) => app.log.warn({ err: loggableError(err) }, 'sms flush failed'))
  })
  return app
}
