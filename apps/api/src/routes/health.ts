import { sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { providerHealth } from '../db/schema'
import { loggableError } from '../core/redact'

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health/live', async () => ({ status: 'ok' }))

  /** Readiness: DB reachable + provider summary. No secrets, no config values. */
  app.get('/api/health', async (req, reply) => {
    try {
      await app.db.execute(sql`select 1`)
      const providers = await app.db
        .select({ provider: providerHealth.provider, kind: providerHealth.kind, status: providerHealth.status, checkedAt: providerHealth.checkedAt })
        .from(providerHealth)
      const degraded = providers.some((p) => p.status === 'down' || p.status === 'degraded')
      return { status: degraded ? 'degraded' : 'ok', db: 'ok', providers, time: new Date().toISOString() }
    } catch (err) {
      req.log.error({ err: loggableError(err) }, 'health check: database unreachable')
      return reply.status(503).send({ status: 'down', db: 'down', providers: [], time: new Date().toISOString() })
    }
  })
}
