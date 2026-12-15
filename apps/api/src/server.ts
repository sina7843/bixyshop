import { buildApp } from './app'
import { loadConfig } from './config'
import { PRUNE_EVERY_MS, pruneHousekeeping } from './core/prune'
import { loggableError } from './core/redact'
import { runPricingSchedule } from './modules/pricing/service'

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
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app.close().finally(() => process.exit(0))
  })
}
await app.listen({ host: config.HOST, port: config.PORT })
