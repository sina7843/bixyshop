import { buildApp } from './app'
import { loadConfig } from './config'
import { PRUNE_EVERY_MS, pruneHousekeeping } from './core/prune'
import { loggableError } from './core/redact'
import { runPricingSchedule } from './modules/pricing/service'
import { sweepOrders } from './modules/orders/service'
import { reconcilePayments } from './modules/payments/service'
import { sweepSupport } from './modules/support/service'
import { sweepOps } from './modules/ops/service'

let config
try {
  config = loadConfig()
} catch (err) {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}

const app = await buildApp(config)
// Housekeeping (F-05): hourly, in-process. Several api replicas would just run the same idempotent DELETEs.
const prune = () =>
  pruneHousekeeping(app.db).then(
    (n) => app.log.info({ pruned: n }, 'housekeeping prune'),
    (err) => app.log.error({ err: loggableError(err) }, 'housekeeping prune failed'),
  )
const pruneTimer = setInterval(prune, PRUNE_EVERY_MS)
pruneTimer.unref()
app.addHook('onClose', async () => clearInterval(pruneTimer))
app.addHook('onReady', async () => void prune())
// BIXY-03: scheduled rate versions and lapsed price overrides, every minute (idempotent, row-locked).
const schedule = () =>
  runPricingSchedule(app.db).then(
    (n) => (n.rates || n.overrides) && app.log.info(n, 'pricing schedule'),
    (err) => app.log.error({ err: loggableError(err) }, 'pricing schedule failed'),
  )
const scheduleTimer = setInterval(schedule, 60_000)
scheduleTimer.unref()
app.addHook('onClose', async () => clearInterval(scheduleTimer))
// BIXY-05: order expiry (stock and KYC exposure released), payment reconciliation, paid-not-delivered alarm, SMS outbox.
const sweep = () =>
  reconcilePayments(app.db, app.payments)
    // BIXY-06: support SLA escalation runs before the SMS outbox flush of sweepOrders, so its alerts go out in the same sweep.
    .then(async (reconciled) => ({ reconciled, support: await sweepSupport(app.db), ...(await sweepOrders(app.db, app.sms)) }))
    // BIXY-07: operational alerts (stale rate, low stock, providers, backlog, overdue rows, unanswered payments).
    .then(async (n) => ({ ...n, ops: await sweepOps(app.db) }))
    .then(
      (n) => (n.reconciled || n.expired || n.overdue || n.support.escalated || n.ops.raised) && app.log.info(n, 'order sweep'),
      (err) => app.log.error({ err: loggableError(err) }, 'order sweep failed'),
    )
const sweepTimer = setInterval(sweep, 60_000)
sweepTimer.unref()
app.addHook('onClose', async () => clearInterval(sweepTimer))
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.close().finally(() => process.exit(0))
  })
}
await app.listen({ host: config.HOST, port: config.PORT })
